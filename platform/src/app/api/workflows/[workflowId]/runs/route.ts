import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { createWorkflowRunWithinQuota, WorkflowRunQuotaUnavailableError } from "@/lib/workflow-run-quota";
import { dispatchWorkflowQueueEvent } from "@/lib/workflow-queue";
import { createWorkflowRunRevisionMetadata } from "@/lib/workflow-approval";

const RunSchema = z.object({ input: z.record(z.string(), z.unknown()).default({}) });

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ workflowId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }
  const { workflowId } = await params;

  const workflow = await prisma.workflow.findFirst({ where: { id: workflowId, userId: session.user.id } });
  if (!workflow) {
    return errorResponse(404, "Workflow not found", "NOT_FOUND");
  }

  const runs = await prisma.workflowRun.findMany({
    where: { workflowId },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { events: { orderBy: { createdAt: "asc" } } },
  });
  return NextResponse.json({ runs });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ workflowId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return errorResponse(401, "Unauthorized", "UNAUTHORIZED");
  }
  if (!isWorkflowExecutionEnabled()) {
    return errorResponse(503, "Workflow execution is not enabled in this environment", "EXECUTION_DISABLED");
  }
  const { workflowId } = await params;
  const body = await req.json().catch(() => ({}));
  const parsed = RunSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, "Invalid run input", "INVALID_INPUT");
  }

  const workflow = await prisma.workflow.findFirst({ where: { id: workflowId, userId: session.user.id } });
  if (!workflow) {
    return errorResponse(404, "Workflow not found", "NOT_FOUND");
  }
  if (workflow.status === "archived") {
    return errorResponse(400, "Archived workflow cannot be run", "WORKFLOW_ARCHIVED");
  }
  if (workflow.status !== "draft" && workflow.status !== "ready") {
    return errorResponse(409, "Workflow is not in a runnable state", "WORKFLOW_NOT_READY");
  }

  const status = workflow.requiresApproval ? "awaiting_approval" : "queued";
  let quotaBoundRun: Awaited<ReturnType<typeof createWorkflowRunWithinQuota>>;
  try {
    quotaBoundRun = await createWorkflowRunWithinQuota({
      userId: session.user.id,
      createData: {
        workflowId,
        initiatedBy: session.user.id,
        status,
        input: JSON.stringify(parsed.data.input),
        events: {
          create: {
            type: status === "queued" ? "queued" : "approval_requested",
            message: status === "queued" ? "Run queued for a future executor." : "Approval is required before this run can execute.",
            metadata: createWorkflowRunRevisionMetadata(workflow.definition, workflow),
          },
        },
      },
      prepareRun: workflow.status === "draft"
        ? async (transaction) => {
          const promoted = await transaction.workflow.updateMany({
            where: { id: workflowId, userId: session.user.id, status: "draft" },
            data: { status: "ready" },
          });
          if (promoted.count !== 1) {
            throw new Error("WORKFLOW_STATE_CHANGED");
          }
        }
        : undefined,
    });
  } catch (error) {
    if (error instanceof WorkflowRunQuotaUnavailableError) {
      return errorResponse(503, "Could not verify the daily workflow run limit. No run was created.", "RUN_QUOTA_UNAVAILABLE");
    }
    if (error instanceof Error && error.message === "WORKFLOW_STATE_CHANGED") {
      return errorResponse(409, "Workflow state changed before the run was created. Refresh and try again.", "WORKFLOW_STATE_CHANGED");
    }
    throw error;
  }
  if (!quotaBoundRun.allowed) {
    return errorResponse(429, quotaBoundRun.reason, "RUN_QUOTA_EXCEEDED");
  }

  const run = quotaBoundRun.run;

  if (status === "queued") {
    const dispatch = await dispatchWorkflowQueueEvent(run.id);
    if (dispatch.state !== "dispatched") {
      console.error("[workflows] queue dispatch did not complete", {
        runId: run.id,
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
  }

  return NextResponse.json({ run }, { status: 201 });
}
