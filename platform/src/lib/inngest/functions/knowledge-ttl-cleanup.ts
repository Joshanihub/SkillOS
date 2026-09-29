/**
 * SkillOS Labs Inc Platform — Knowledge Document TTL Cleanup Cron
 *
 * BQ-10: Purges expired KnowledgeDocument records on a daily schedule.
 *
 * Why this matters:
 * - RSS and web-scrape jobs set TTL dates on ingested content (30–180 days).
 * - Without periodic cleanup, the KnowledgeDocument table grows unboundedly.
 * - Stale documents skew retrieval relevance scores and vector search results.
 *
 * Schedule: Daily at 03:00 UTC (after the connector health check at 02:00).
 *
 * Design decisions:
 * - Deletes are batched (MAX_DELETE_BATCH = 500) to avoid long-running
 *   transactions that lock the table and impact live reads.
 * - The function loops until no more expired documents remain, ensuring
 *   a backlog from a missed run is fully cleared in a single execution.
 * - `deletedCount` and `batchCount` are returned for monitoring dashboards.
 * - An optional dry-run mode (event.data.dryRun = true) reports what would
 *   be deleted without actually removing anything — safe for incident review.
 *
 * 3AM Test: if the cron fails partway, the next daily run picks up where it
 * left off because `expiresAt <= now` is re-evaluated fresh each run.
 */
import "server-only";

import { inngest } from "../client";
import { prisma } from "@/lib/prisma";

/** Maximum rows deleted per Prisma deleteMany call to bound transaction time. */
const MAX_DELETE_BATCH = 500;

export const knowledgeTtlCleanup = inngest.createFunction(
  {
    id: "knowledge-ttl-cleanup",
    name: "Knowledge Document TTL Cleanup",
    retries: 1,
    concurrency: { limit: 1 }, // Only one cleanup sweep at a time
    triggers: [
      { cron: "0 3 * * *" }, // Daily at 03:00 UTC
      { event: "knowledge/ttl.cleanup" }, // Manual trigger / dry-run
    ],
  },
  async ({ event, step }) => {
    const dryRun = (event.data as { dryRun?: boolean })?.dryRun === true;
    const now = new Date();

    // ── 1. Count how many records are expired ──────────────────────────────
    const expiredCount = await step.run("count-expired", async () => {
      return prisma.knowledgeDocument.count({
        where: { expiresAt: { lte: now } },
      });
    });

    if (expiredCount === 0) {
      return {
        status: "completed",
        dryRun,
        expiredFound: 0,
        deletedCount: 0,
        batchCount: 0,
        message: "No expired knowledge documents found.",
      };
    }

    if (dryRun) {
      return {
        status: "dry_run",
        dryRun: true,
        expiredFound: expiredCount,
        deletedCount: 0,
        batchCount: 0,
        message: `Dry run: ${expiredCount} document(s) would be deleted.`,
      };
    }

    // ── 2. Delete in bounded batches until none remain ─────────────────────
    let totalDeleted = 0;
    let batchCount = 0;
    let continueDeleting = true;

    while (continueDeleting) {
      const batchIndex = batchCount;

      const batchDeleted = await step.run(`delete-batch-${batchIndex}`, async () => {
        // First: find the IDs to delete (cursor-based to avoid table scan repeats)
        const toDelete = await prisma.knowledgeDocument.findMany({
          where: { expiresAt: { lte: now } },
          select: { id: true },
          take: MAX_DELETE_BATCH,
          orderBy: { expiresAt: "asc" }, // Oldest-first for predictable batching
        });

        if (toDelete.length === 0) return 0;

        const ids = toDelete.map((r) => r.id);
        const result = await prisma.knowledgeDocument.deleteMany({
          where: { id: { in: ids } },
        });

        return result.count;
      });

      totalDeleted += batchDeleted;
      batchCount++;

      // Stop if this batch was smaller than the max — nothing left to delete
      if (batchDeleted < MAX_DELETE_BATCH) {
        continueDeleting = false;
      }

      // Safety valve: cap at 50 batches (25,000 records) per run to avoid
      // an unbounded loop if expiresAt keeps being set in the past by a bug.
      if (batchCount >= 50) {
        continueDeleting = false;
        console.warn(
          `[knowledge-ttl-cleanup] Safety cap reached after ${batchCount} batches. ` +
          `${totalDeleted} records deleted. Remaining will be handled in the next run.`
        );
      }
    }

    console.log(
      `[knowledge-ttl-cleanup] Completed: deleted=${totalDeleted} batches=${batchCount} expiredFound=${expiredCount}`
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
