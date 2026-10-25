import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isWorkflowExecutionEnabled } from "@/lib/workflow-execution";
import { createWorkflowRunWithinQuota, WorkflowRunQuotaUnavailableError } from "@/lib/workflow-run-quota";
import { dispatchWorkflowQueueEvent } from "@/lib/workflow-queue";
import { createWorkflowRunRevisionMetadata } from "@/lib/workflow-approval";
import { MAX_WORKFLOW_RUN_INPUT_BYTES, normalizeWorkflowRunInput, WorkflowRunInputValidationError } from "@/lib/workflow-graph";
import { checkWorkflowSkillActivation, readWorkflowSkillNames } from "@/lib/workflow-skill-activation";

const WORKFLOW_RUN_REQUEST_ENVELOPE_BYTES = 2_000;
const MAX_WORKFLOW_RUN_REQUEST_BYTES = MAX_WORKFLOW_RUN_INPUT_BYTES + WORKFLOW_RUN_REQUEST_ENVELOPE_BYTES;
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
  const declaredLength = Number(req.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_WORKFLOW_RUN_REQUEST_BYTES) {
    return errorResponse(413, "Workflow run input exceeds the 10,000-byte limit.", "INPUT_TOO_LARGE");
  }
  let bodyText: string;
  try {
    bodyText = await req.text();
  } catch {
    return errorResponse(400, "Workflow run request body could not be read.", "INVALID_INPUT");
  }
  if (Buffer.byteLength(bodyText, "utf8") > MAX_WORKFLOW_RUN_REQUEST_BYTES) {
    return errorResponse(413, "Workflow run input exceeds the 10,000-byte limit.", "INPUT_TOO_LARGE");
  }
  let body: unknown = {};
  try {
    body = bodyText ? JSON.parse(bodyText) as unknown : {};
  } catch {
    return errorResponse(400, "Workflow run request must be valid JSON.", "INVALID_INPUT");
  }
  const parsed = RunSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, "Invalid run input", "INVALID_INPUT");
  }
  let runInput: Record<string, unknown>;
  try {
    runInput = normalizeWorkflowRunInput(parsed.data.input);
  } catch (error) {
    if (error instanceof WorkflowRunInputValidationError && error.code === "too_large") {
      return errorResponse(413, error.message, "INPUT_TOO_LARGE");
    }
    return errorResponse(400, error instanceof Error ? error.message : "Invalid run input", "INVALID_INPUT");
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

  const skillNames = readWorkflowSkillNames(workflow.definition);
  if (!skillNames) {
    return errorResponse(409, "Workflow definition has no valid skill sequence and cannot be run.", "INVALID_WORKFLOW_DEFINITION");
  }
  const skillActivation = await checkWorkflowSkillActivation(skillNames);
  if (!skillActivation.allowed) {
    return errorResponse(skillActivation.status, skillActivation.message, skillActivation.code);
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
        input: JSON.stringify(runInput),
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
