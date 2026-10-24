/**
 * Purges assistant feedback after its declared 90-day retention window.
 * The bounded, repeatable sweep preserves usable dashboard metrics while
 * limiting how long optional message excerpts and comments remain stored.
 */
import "server-only";

import { inngest } from "../client";
import { prisma } from "@/lib/prisma";

const MAX_DELETE_BATCH = 500;
const MAX_DELETE_BATCHES = 50;

export const assistantFeedbackTtlCleanup = inngest.createFunction(
  {
    id: "assistant-feedback-ttl-cleanup",
    name: "Assistant Feedback Retention Cleanup",
    retries: 1,
    concurrency: { limit: 1 },
    triggers: [
      { cron: "0 5 * * *" },
      { event: "assistant-feedback/ttl.cleanup" },
    ],
  },
  async ({ event, step }) => {
    const dryRun = (event.data as { dryRun?: boolean } | undefined)?.dryRun === true;
    const now = new Date();
    const expiredCount = await step.run("count-expired-feedback", () =>
      prisma.assistantFeedback.count({ where: { expiresAt: { lte: now } } }),
    );

    if (expiredCount === 0 || dryRun) {
      return {
        status: dryRun ? "dry_run" : "completed",
        dryRun,
        expiredFound: expiredCount,
        deletedCount: 0,
        batchCount: 0,
      };
    }

    let deletedCount = 0;
    let batchCount = 0;

    while (batchCount < MAX_DELETE_BATCHES) {
      const currentBatch = batchCount;
      const batchDeleted = await step.run(`delete-expired-feedback-${currentBatch}`, async () => {
        const expiredRows = await prisma.assistantFeedback.findMany({
          where: { expiresAt: { lte: now } },
          select: { id: true },
          take: MAX_DELETE_BATCH,
          orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
        });

        if (expiredRows.length === 0) return 0;
        const deleted = await prisma.assistantFeedback.deleteMany({
          where: {
            id: { in: expiredRows.map((row) => row.id) },
            expiresAt: { lte: now },
          },
        });
        return deleted.count;
      });

      deletedCount += batchDeleted;
      batchCount += 1;
      if (batchDeleted < MAX_DELETE_BATCH) break;
    }

    if (batchCount === MAX_DELETE_BATCHES && deletedCount < expiredCount) {
      console.warn("[assistant-feedback-ttl-cleanup] safety cap reached", {
        component: "assistant-feedback-ttl-cleanup",
        check: "bounded-delete-sweep",
        deletedCount,
        expiredFound: expiredCount,
      });
    }

    return { status: "completed", dryRun: false, expiredFound: expiredCount, deletedCount, batchCount };
  },
);
