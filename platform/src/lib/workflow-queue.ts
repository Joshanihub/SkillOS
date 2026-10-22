import { inngest } from "./inngest/client";
import { prisma } from "./prisma";

const WORKFLOW_QUEUE_EVENT = "workflow/run.queued";
const QUEUE_FAILURE_MESSAGE = "The execution queue could not accept this run; no active worker claimed it.";

export function createWorkflowQueueEvent(runId: string): {
  id: string;
  name: typeof WORKFLOW_QUEUE_EVENT;
  data: { runId: string };
} {
  return {
    id: `workflow-run-${runId}`,
    name: WORKFLOW_QUEUE_EVENT,
    data: { runId },
  };
}

export interface WorkflowQueueOperations {
  send(runId: string): Promise<unknown>;
  failIfQueued(runId: string, failedAt: Date, failureMessage: string): Promise<boolean>;
  getStatus(runId: string): Promise<string | null>;
}

export type WorkflowQueueDispatchResult =
  | { state: "dispatched" }
  | { state: "failed"; errorType: string }
  | { state: "already_claimed"; runStatus: string | null; errorType: string }
  | { state: "unknown"; errorType: string };

export function createWorkflowQueueDispatcher(operations: WorkflowQueueOperations) {
  return async function dispatchWorkflowQueueEvent(runId: string): Promise<WorkflowQueueDispatchResult> {
    try {
      await operations.send(runId);
      return { state: "dispatched" };
    } catch (error) {
      const errorType = error instanceof Error ? error.name : "unknown";

      try {
        const markedFailed = await operations.failIfQueued(runId, new Date(), QUEUE_FAILURE_MESSAGE);
        if (markedFailed) return { state: "failed", errorType };

        return {
          state: "already_claimed",
          runStatus: await operations.getStatus(runId),
          errorType,
        };
      } catch {
        return { state: "unknown", errorType };
      }
    }
  };
}

export const dispatchWorkflowQueueEvent = createWorkflowQueueDispatcher({
  send: (runId) => inngest.send(createWorkflowQueueEvent(runId)),
  failIfQueued: (runId, failedAt, failureMessage) => prisma.$transaction(async (transaction) => {
    const changed = await transaction.workflowRun.updateMany({
      where: { id: runId, status: "queued" },
      data: { status: "failed", error: failureMessage, finishedAt: failedAt },
    });

    if (changed.count === 0) return false;

    await transaction.workflowEvent.create({
      data: { runId, type: "status_changed", message: failureMessage },
    });
    return true;
  }),
  getStatus: async (runId) => {
    const run = await prisma.workflowRun.findUnique({ where: { id: runId }, select: { status: true } });
    return run?.status ?? null;
  },
});
