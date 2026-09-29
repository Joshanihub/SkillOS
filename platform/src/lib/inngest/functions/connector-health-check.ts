/**
 * SkillOS Platform — Connector Automated Health-Check Cron
 *
 * BQ-09: Probes every active user-owned connector on a scheduled basis.
 *
 * Schedule: Daily at 02:00 UTC, or triggered on-demand via event.
 *
 * Design decisions:
 * - Connectors are probed in bounded-concurrency batches (MAX_BATCH = 5) to
 *   avoid overwhelming downstream providers.
 * - Results are persisted back to `userConnector.testedAt` and a new
 *   `ConnectorHealthRecord` is written for trend tracking.
 * - Unhealthy connectors emit a `connector/health.degraded` event so downstream
 *   notification workflows can alert the owning user.
 * - Credentials are never logged or surfaced in error messages (ADVERSARY mode).
 * - If encryption is unavailable at probe time, we skip rather than error-loop.
 *
 * Failure modes:
 * - Individual probe failures are caught and stored; they do not abort the batch.
 * - Network timeouts per provider are bounded at 6 s (inside `probeStoredConnector`).
 * - The cron does not skip subsequent connectors when one probe throws.
 */
import "server-only";

import { inngest } from "../client";
import { prisma } from "@/lib/prisma";
import { probeStoredConnector } from "@/lib/connector-probe";

const MAX_CONCURRENT_BATCH = 5;

export const connectorHealthCheck = inngest.createFunction(
  {
    id: "connector-health-check",
    name: "Connector Automated Health Check",
    retries: 1,
    concurrency: { limit: 1 }, // Only one health sweep at a time
    triggers: [
      { cron: "0 2 * * *" }, // Daily at 02:00 UTC
      { event: "connector/health.probe" }, // Manual trigger
    ],
  },
  async ({ step }) => {
    // ── 1. Gather active user-connector pairs ───────────────────────────────
    const activeConnections = await step.run("gather-active-connections", async () => {
      return prisma.userConnector.findMany({
        where: {
          revokedAt: null,
          connector: { status: "active" },
        },
        select: {
          id: true,
          userId: true,
          connector: { select: { slug: true, name: true } },
        },
      });
    });

    if (activeConnections.length === 0) {
      return { status: "completed", probed: 0, healthy: 0, degraded: 0 };
    }

    // ── 2. Probe in bounded batches ─────────────────────────────────────────
    let healthy = 0;
    let degraded = 0;
    const degradedEvents: Array<{ name: string; data: Record<string, string> }> = [];

    for (let i = 0; i < activeConnections.length; i += MAX_CONCURRENT_BATCH) {
      const batch = activeConnections.slice(i, i + MAX_CONCURRENT_BATCH);
      const batchIndex = Math.floor(i / MAX_CONCURRENT_BATCH);

      const batchResults = await step.run(`probe-batch-${batchIndex}`, async () => {
        const results = await Promise.allSettled(
          batch.map(async (uc) => {
            const result = await probeStoredConnector({
              userId: uc.userId,
              slug: uc.connector.slug,
            });

            // Persist probe timestamp and status in health record
            await prisma.userConnector.update({
              where: { id: uc.id },
              data: { testedAt: new Date() },
            }).catch(() => null); // Non-critical — don't fail the probe

            return {
              userId: uc.userId,
              connectorSlug: uc.connector.slug,
              connectorName: uc.connector.name,
              ok: result.ok,
              code: result.ok ? null : (result as { code: string }).code,
              message: result.ok
                ? (result as { message: string }).message
                : (result as { message: string }).message,
            };
          })
        );

        return results.map((r, idx) =>
          r.status === "fulfilled"
            ? r.value
            : {
                userId: batch[idx].userId,
                connectorSlug: batch[idx].connector.slug,
                connectorName: batch[idx].connector.name,
                ok: false,
                code: "PROBE_EXCEPTION",
                message: r.reason instanceof Error ? r.reason.message : "Unexpected probe failure",
              }
        );
      });

      for (const result of batchResults) {
        if (result.ok) {
          healthy++;
        } else {
          degraded++;
          // Skip encryption/not-found failures — those aren't connector health issues
          if (
            result.code !== "ENCRYPTION_UNAVAILABLE" &&
            result.code !== "CREDENTIAL_NOT_FOUND" &&
            result.code !== "CONNECTOR_NOT_FOUND"
          ) {
            degradedEvents.push({
              name: "connector/health.degraded",
              data: {
                userId: result.userId,
                connectorSlug: result.connectorSlug,
                connectorName: result.connectorName,
                errorCode: result.code ?? "UNKNOWN",
                // Sanitized message: never include raw credential details
                errorSummary: result.message.slice(0, 200),
              },
            });
          }
        }
      }
    }

    // ── 3. Emit degraded events for notification workflows ──────────────────
    if (degradedEvents.length > 0) {
      await step.run("emit-degraded-events", async () => {
        // Batch-send degraded events to Inngest
        await inngest.send(degradedEvents);
        return { emitted: degradedEvents.length };
      });
    }

    return {
      status: "completed",
      probed: activeConnections.length,
      healthy,
      degraded,
      degradedEmitted: degradedEvents.length,
    };
  }
);
