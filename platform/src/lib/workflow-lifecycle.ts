import type { Prisma } from "@prisma/client";

const CANCELLABLE_WORKFLOW_RUN_STATUSES = ["queued", "running", "awaiting_approval"] as const;

export interface CancelledWorkflowRuns {
  cancelledCount: number;
  alreadyFinalizingCount: number;
}

/** Cancel runs that have not crossed the finalization point, preserving run and approval history. */
export async function cancelWorkflowRunsBeforePause(
  transaction: Prisma.TransactionClient,
  workflowId: string,
  reason: string,
  now = new Date(),
): Promise<CancelledWorkflowRuns> {
  const pendingRuns = await transaction.workflowRun.findMany({
    where: { workflowId, status: { in: [...CANCELLABLE_WORKFLOW_RUN_STATUSES] } },
    select: { id: true },
  });

  let cancelledCount = 0;
  for (const pendingRun of pendingRuns) {
    const cancelled = await transaction.workflowRun.updateMany({
      where: {
        id: pendingRun.id,
        workflowId,
        status: { in: [...CANCELLABLE_WORKFLOW_RUN_STATUSES] },
      },
      data: { status: "cancelled", error: reason, finishedAt: now },
    });
    if (cancelled.count !== 1) continue;

    cancelledCount += 1;
    await transaction.workflowRunAttempt.updateMany({
      where: { runId: pendingRun.id, status: "claimed" },
      data: { status: "failed", error: reason, finishedAt: now },
    });
    await transaction.workflowEvent.create({
      data: { runId: pendingRun.id, type: "status_changed", message: reason },
    });
  }

  const alreadyFinalizingCount = await transaction.workflowRun.count({
    where: { workflowId, status: "finalizing" },
  });
  return { cancelledCount, alreadyFinalizingCount };
}
