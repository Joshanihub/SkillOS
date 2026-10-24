import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { AgentCoordinatorError, listExecutions, startExecution } from "@/lib/agent-coordinator";
import { AGENT_EXECUTION_MAX_INPUT_CHARACTERS } from "@/lib/agent-execution-policy";
import { sanitizeAgentExecutionMetadata } from "@/lib/agent-execution-lifecycle";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const StartAgentExecutionSchema = z.object({
  task: z.string().trim().min(1).max(AGENT_EXECUTION_MAX_INPUT_CHARACTERS),
  confirmExternalProcessing: z.literal(true),
}).strict();

function errorResponse(status: number, error: string, code: string): NextResponse {
  return NextResponse.json({ error, code }, { status, headers: { "Cache-Control": "no-store" } });
}

function statusForCoordinatorError(error: AgentCoordinatorError): number {
  switch (error.code) {
    case "SEAT_NOT_FOUND": return 404;
    case "EXECUTION_ALREADY_RUNNING": return 409;
    case "SKILL_QUOTA_EXCEEDED": return 429;
    case "SKILL_ENTITLEMENT_DENIED": return 403;
    case "QUOTA_UNAVAILABLE": return 503;
    case "MODEL_PROVIDER_NOT_CONFIGURED": return 503;
    case "SKILL_NOT_EXECUTABLE": return 422;
    case "SKILL_ARTIFACT_INVALID": return 503;
    case "JOB_DISPATCH_FAILED": return 503;
    case "KILL_SWITCH_ACTIVE": return 423;
    case "KILL_SWITCH_CHECK_FAILED": return 503;
    case "EXTERNAL_PROCESSING_CONSENT_REQUIRED": return 400;
    case "INVALID_INPUT": return 422;
    case "INPUT_TOO_LARGE": return 413;
    case "INVALID_AGENT_CONFIGURATION": return 422;
    default: return 422;
  }
}

/** GET /api/orgs/[orgId]/agents/[agentId]/executions */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ orgId: string; agentId: string }> },
): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return errorResponse(401, "Unauthorized", "UNAUTHORIZED");

  const { orgId, agentId } = await params;
  try {
    const membership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: session.user.id, orgId } },
      select: { joinedAt: true },
    });
    if (!membership?.joinedAt) return errorResponse(403, "Access denied to this organization.", "FORBIDDEN");

    const scopedSeat = await prisma.agentSeat.findFirst({ where: { id: agentId, orgId }, select: { id: true } });
    if (!scopedSeat) return errorResponse(404, "Agent seat not found.", "SEAT_NOT_FOUND");

    const runs = await listExecutions(agentId, session.user.id, { limit: 20 });
    return NextResponse.json({ executions: runs.map((run) => ({
      id: run.id,
      status: run.status,
      pausedReason: run.pausedReason,
      input: run.input,
      output: run.output,
      logs: run.logs,
      metadata: sanitizeAgentExecutionMetadata(run.metadata),
      startedAt: run.startedAt.toISOString(),
      completedAt: run.completedAt?.toISOString() ?? null,
    })) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AgentCoordinatorError) return errorResponse(statusForCoordinatorError(error), error.message, error.code);
    console.error("[org-agent-execution] history lookup failed", { errorType: error instanceof Error ? error.name : "unknown", orgId, agentId });
    return errorResponse(503, "Agent execution history is temporarily unavailable.", "EXECUTION_HISTORY_UNAVAILABLE");
  }
}

/** POST /api/orgs/[orgId]/agents/[agentId]/executions */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ orgId: string; agentId: string }> },
): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return errorResponse(401, "Unauthorized", "UNAUTHORIZED");

  const { orgId, agentId } = await params;
  let membership;
  try {
    membership = await prisma.orgMembership.findUnique({
      where: { userId_orgId: { userId: session.user.id, orgId } },
      select: { joinedAt: true },
    });
  } catch (error) {
    console.error("[org-agent-execution] membership check failed", { errorType: error instanceof Error ? error.name : "unknown", orgId, agentId });
    return errorResponse(503, "Organization access could not be verified. Try again shortly.", "ORGANIZATION_ACCESS_UNAVAILABLE");
  }
  if (!membership?.joinedAt) return errorResponse(403, "Access denied to this organization.", "FORBIDDEN");

  try {
    const scopedSeat = await prisma.agentSeat.findFirst({ where: { id: agentId, orgId, status: "active" }, select: { id: true } });
    if (!scopedSeat) return errorResponse(404, "Agent seat not found or archived.", "SEAT_NOT_FOUND");
  } catch (error) {
    console.error("[org-agent-execution] seat scope check failed", { errorType: error instanceof Error ? error.name : "unknown", orgId, agentId });
    return errorResponse(503, "Agent seat access could not be verified. Try again shortly.", "AGENT_DATA_UNAVAILABLE");
  }

  const rawBody: unknown = await request.json().catch(() => null);
  const parsed = StartAgentExecutionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide a task between 1 and 10,000 characters and confirm external model processing.", code: "VALIDATION_ERROR", details: parsed.error.flatten() }, { status: 422 });
  }

  try {
    const execution = await startExecution({
      agentId,
      userId: session.user.id,
      input: { task: parsed.data.task },
      consentExternalProcessing: parsed.data.confirmExternalProcessing,
    });

    return NextResponse.json({
      executionId: execution.id,
      status: execution.status,
      createdAt: execution.startedAt.toISOString(),
      message: "The agent run was queued. The worker has not yet confirmed execution.",
    }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AgentCoordinatorError) {
      return errorResponse(statusForCoordinatorError(error), error.message, error.code);
    }
    console.error("[org-agent-execution] start failed", {
      errorType: error instanceof Error ? error.name : "unknown",
      orgId,
      agentId,
    });
    return errorResponse(503, "The agent run could not be queued. No successful execution is reported.", "EXECUTION_QUEUE_UNAVAILABLE");
  }
}
