import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { dispatchWorkflowQueueEvent } from "@/lib/workflow-queue";

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ workflowId: string; runId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }
  if (!isWorkflowExecutionEnabled()) {
    return errorResponse(503, "Workflow execution is not enabled in this environment", "EXECUTION_DISABLED");
  }
  const { workflowId, runId } = await params;

  const run = await prisma.workflowRun.findFirst({
    where: { id: runId, workflowId, workflow: { userId: session.user.id } },
    select: { id: true, status: true },
  });
  if (!run) {
    return errorResponse(404, "Workflow run not found", "NOT_FOUND");
  }
  if (run.status !== "awaiting_approval") {
    return errorResponse(409, "Only runs awaiting approval can be approved", "INVALID_STATE");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const claimed = await tx.workflowRun.updateMany({
      where: {
        id: run.id,
        workflowId,
        status: "awaiting_approval",
        workflow: { userId: session.user.id },
      },
      data: { status: "queued" },
    });
    if (claimed.count !== 1) return null;

    await tx.workflowEvent.create({ data: { runId: run.id, type: "approved", message: "Run approved and queued for a future executor." } });
    return tx.workflowRun.findUnique({ where: { id: run.id }, select: { id: true, status: true } });
  });
  if (!updated) {
    return errorResponse(409, "This run changed before approval completed. Refresh its status and try again.", "INVALID_STATE");
  }

  const dispatch = await dispatchWorkflowQueueEvent(updated.id);
  if (dispatch.state !== "dispatched") {
    console.error("[workflows] approved run queue dispatch did not complete", {
      runId: updated.id,
      state: dispatch.state,
      errorType: dispatch.errorType,
      runStatus: dispatch.state === "already_claimed" ? dispatch.runStatus : undefined,
    });
    const message = dispatch.state === "failed"
      ? "The execution queue rejected this run; the run was marked failed."
      : dispatch.state === "already_claimed"
        ? "Queue acknowledgement failed after a worker claimed this run. Check run status before retrying."
        : "Queue dispatch could not be confirmed. Check run status before retrying.";
    return errorResponse(503, message, "QUEUE_DISPATCH_FAILED");
  }

  return NextResponse.json({ run: updated });
}
