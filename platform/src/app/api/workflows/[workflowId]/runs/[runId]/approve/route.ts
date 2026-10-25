import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { dispatchWorkflowQueueEvent } from "@/lib/workflow-queue";
import { getWorkflowExecutionFingerprint, readWorkflowRunRevisionFingerprint } from "@/lib/workflow-approval";
import { checkWorkflowSkillActivation, readWorkflowSkillNames } from "@/lib/workflow-skill-activation";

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
    include: {
      workflow: { select: { userId: true, orgId: true, definition: true, requiresApproval: true, triggerType: true, githubRepository: true, status: true } },
      events: {
        where: { type: { in: ["queued", "approval_requested"] } },
        orderBy: { createdAt: "asc" },
        take: 1,
        select: { metadata: true },
      },
    },
  });
  if (!run) {
    return errorResponse(404, "Workflow run not found", "NOT_FOUND");
  }
  if (run.status !== "awaiting_approval") {
    return errorResponse(409, "Only runs awaiting approval can be approved", "INVALID_STATE");
  }
  if (run.workflow.status !== "ready") {
    return errorResponse(409, "The workflow must be ready before an awaiting run can be approved", "WORKFLOW_NOT_READY");
  }

  const skillNames = readWorkflowSkillNames(run.workflow.definition);
  if (!skillNames) {
    return errorResponse(409, "Workflow definition has no valid skill sequence and cannot be approved for execution.", "INVALID_WORKFLOW_DEFINITION");
  }
  const skillActivation = await checkWorkflowSkillActivation(skillNames);
  if (!skillActivation.allowed) {
    return errorResponse(skillActivation.status, skillActivation.message, skillActivation.code);
  }

  const queuedFingerprint = readWorkflowRunRevisionFingerprint(run.events[0]?.metadata ?? null);
  const currentFingerprint = getWorkflowExecutionFingerprint(run.workflow.definition, run.workflow);
  if (!queuedFingerprint || queuedFingerprint !== currentFingerprint) {
    return errorResponse(409, "The workflow changed after this run was requested. Create a new run and review its current definition.", "WORKFLOW_CHANGED");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const claimed = await tx.workflowRun.updateMany({
      where: {
        id: run.id,
        workflowId,
        status: "awaiting_approval",
        workflow: {
          userId: session.user.id,
          definition: run.workflow.definition,
          requiresApproval: true,
          status: "ready",
        },
      },
      data: { status: "queued" },
    });
    if (claimed.count !== 1) return null;

    await tx.workflowEvent.create({
      data: {
        runId: run.id,
        type: "approved",
        message: "Run approved and queued by the workflow owner.",
        metadata: JSON.stringify({ approvedBy: session.user.id, scope: "run", workflowExecutionFingerprint: currentFingerprint }),
      },
    });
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
    return NextResponse.json({
      error: message,
      code: "QUEUE_DISPATCH_FAILED",
      runId: updated.id,
      runStatus: updated.status,
      dispatchState: dispatch.state,
    }, { status: 503 });
  }

  return NextResponse.json({ run: updated });
}
