/**
 * SkillOS Labs Inc Platform — Expired API Key Cleanup Cron
 *
 * Purges API keys whose `expiresAt` is in the past on a daily schedule.
 *
 * Why this matters:
 * - `validateApiKey` already rejects expired keys at request time, but the
 *   records accumulate in the `ApiKey` table indefinitely.
 * - Over time, an un-pruned table skews the key-count check used to enforce
 *   per-plan key limits, potentially blocking new key creation for users who
 *   have many expired historical keys.
 * - The cleanup also reduces the attack surface: expired key hashes stored in
 *   the database are unnecessary credential material.
 *
 * Schedule: Daily at 04:00 UTC (after knowledge-ttl-cleanup at 03:00).
 *
 * Design decisions:
 * - Hard-deletes expired keys rather than soft-deleting. `revokedAt` keys
 *   serve as the soft-deleted audit trail; `expiresAt` expiry is a
 *   compliance/lifecycle event that warrants full removal.
 * - Batched deletes (MAX_DELETE_BATCH = 500) to keep transaction times bounded.
 * - `dryRun` mode for incident-safe pre-checks.
 * - Excludes keys that are already revoked (revokedAt IS NOT NULL) — those
 *   are managed by a separate retention policy and should not be double-deleted.
 *
 * 3AM Test: if the cron fails mid-sweep, re-running it on the next schedule
 * is fully safe — expired records are idempotently re-queryable.
 *
 * Successor Test: the schedule (04:00 UTC), batch cap (50 × 500 = 25,000 rows),
 * and dry-run trigger (`apikey/expiry.cleanup` event with `dryRun: true`) are
 * all self-documented here.
 */
import "server-only";

import { inngest } from "../client";
import { prisma } from "@/lib/prisma";

/** Maximum rows deleted per Prisma deleteMany call to keep transactions short. */
const MAX_DELETE_BATCH = 500;

export const apikeyExpiryCleanup = inngest.createFunction(
  {
    id: "apikey-expiry-cleanup",
    name: "Expired API Key Cleanup",
    retries: 1,
    concurrency: { limit: 1 }, // Only one sweep at a time — prevents parallel double-deletes
    triggers: [
      { cron: "0 4 * * *" }, // Daily at 04:00 UTC
      { event: "apikey/expiry.cleanup" }, // Manual trigger / dry-run
    ],
  },
  async ({ event, step }) => {
    const dryRun = (event.data as { dryRun?: boolean })?.dryRun === true;
    const now = new Date();

    // ── 1. Count how many keys are expired and not yet revoked ────────────────
    const expiredCount = await step.run("count-expired-keys", async () => {
      return prisma.apiKey.count({
        where: {
          expiresAt: { lte: now },
          revokedAt: null, // Don't double-count already-revoked keys
        },
      });
    });

    if (expiredCount === 0) {
      return {
        status: "completed",
        dryRun,
        expiredFound: 0,
        deletedCount: 0,
        batchCount: 0,
        message: "No expired API keys found.",
      };
    }

    if (dryRun) {
      return {
        status: "dry_run",
        dryRun: true,
        expiredFound: expiredCount,
        deletedCount: 0,
        batchCount: 0,
        message: `Dry run: ${expiredCount} expired API key(s) would be permanently deleted.`,
      };
    }

    // ── 2. Delete in bounded batches until none remain ─────────────────────────
    let totalDeleted = 0;
    let batchCount = 0;
    let continueDeleting = true;

    while (continueDeleting) {
      const batchIndex = batchCount;

      const batchDeleted = await step.run(`delete-batch-${batchIndex}`, async () => {
        // Fetch IDs to delete — cursor approach avoids repeated full-table scans.
        const toDelete = await prisma.apiKey.findMany({
          where: {
            expiresAt: { lte: now },
            revokedAt: null,
          },
          select: { id: true },
          take: MAX_DELETE_BATCH,
          orderBy: { expiresAt: "asc" }, // Oldest-first for predictable ordering
        });

        if (toDelete.length === 0) return 0;

        const ids = toDelete.map((k) => k.id);
        const result = await prisma.apiKey.deleteMany({
          where: { id: { in: ids } },
        });

        return result.count;
      });

      totalDeleted += batchDeleted;
      batchCount++;

      // Stop when the last batch returned fewer rows than the maximum —
      // that means the table is now empty for this query.
      if (batchDeleted < MAX_DELETE_BATCH) {
        continueDeleting = false;
      }

      // Safety cap: never loop more than 50 times (25,000 rows) per run.
      // A backlog larger than this suggests a bug setting expiresAt in the past.
      if (batchCount >= 50) {
        continueDeleting = false;
        console.warn(
          `[apikey-expiry-cleanup] Safety cap reached after ${batchCount} batches. ` +
          `${totalDeleted} keys deleted. Remaining will be handled in the next run.`
        );
      }
    }

    console.log(
      `[apikey-expiry-cleanup] Completed: deleted=${totalDeleted} batches=${batchCount} expiredFound=${expiredCount}`
    );

    return {
      status: "completed",
      dryRun: false,
      expiredFound: expiredCount,
      deletedCount: totalDeleted,
      batchCount,
    };
  }
);
