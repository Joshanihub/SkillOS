import { NextResponse } from "next/server";
import { z } from "zod";
import { AgentCoordinatorError } from "./agent-coordinator";
import { canAccessAgentSeat } from "./agent-execution-policy";
import { AGENT_EXECUTION_CONTROL_POLL_INTERVAL_MS } from "./agent-execution-provider-control";

export const AGENT_EXECUTION_CONTROL_MAX_BODY_BYTES = 2_048;

const ExecutionControlSchema = z.object({
  action: z.enum(["pause", "resume", "terminate"]),
  reason: z.string().trim().max(500).optional(),
}).strict();

export type AgentExecutionControlAction = "pause" | "resume" | "terminate";

interface RouteParams {
  orgId: string;
  agentId: string;
  executionId: string;
}

interface MembershipRecord {
  role: string;
  joinedAt: Date | string | null;
}

interface SeatRecord {
  id: string;
  userId: string;
  orgId: string | null;
}

interface ExecutionRecord {
  id: string;
  status: string;
}

export interface AgentExecutionControlResult extends ExecutionRecord {
  pausedReason: string | null;
}

interface AuditEventInput {
  orgId: string;
  actorUserId: string;
  action: string;
  targetType: "agent_execution";
  targetId: string;
  details: Record<string, string | null>;
}

interface AuditEventUpdate {
  action: string;
  details: Record<string, string | null>;
}

export interface AgentExecutionControlRouteDependencies {
  authenticate: () => Promise<{ user?: { id?: string | null } } | null>;
  findMembership: (userId: string, orgId: string) => Promise<MembershipRecord | null>;
  findSeat: (agentId: string, orgId: string) => Promise<SeatRecord | null>;
  findExecution: (executionId: string, agentId: string) => Promise<ExecutionRecord | null>;
  createAuditEvent: (input: AuditEventInput) => Promise<{ id: string }>;
  updateAuditEvent: (eventId: string, input: AuditEventUpdate) => Promise<void>;
  pauseExecution: (executionId: string, userId: string, reason?: string) => Promise<AgentExecutionControlResult>;
  resumeExecution: (executionId: string, userId: string) => Promise<AgentExecutionControlResult>;
  terminateExecution: (executionId: string, userId: string, reason?: string) => Promise<AgentExecutionControlResult>;
  logError?: (event: string, details: Record<string, string>) => void;
}

type BoundedJsonBody =
  | { status: "ok"; value: unknown }
  | { status: "too_large" | "invalid_json" };

async function readBoundedJsonBody(request: Request): Promise<BoundedJsonBody> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > AGENT_EXECUTION_CONTROL_MAX_BODY_BYTES) {
    return { status: "too_large" };
  }

  const reader = request.body?.getReader();
  if (!reader) return { status: "invalid_json" };

  const chunks: Uint8Array[] = [];
  let bodyBytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bodyBytes += chunk.value.byteLength;
      if (bodyBytes > AGENT_EXECUTION_CONTROL_MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { status: "too_large" };
      }
      chunks.push(chunk.value);
    }
  } catch {
    return { status: "invalid_json" };
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(bodyBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { status: "ok", value: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { status: "invalid_json" };
  }
}

function errorResponse(
  status: number,
  error: string,
  code: string,
  extra: Record<string, unknown> = {},
): NextResponse {
  return NextResponse.json({ error, code, ...extra }, { status, headers: { "Cache-Control": "no-store" } });
}

function statusForCoordinatorError(error: AgentCoordinatorError): number {
  switch (error.code) {
    case "EXECUTION_NOT_FOUND":
    case "SEAT_NOT_FOUND":
      return 404;
    case "FORBIDDEN":
      return 403;
    case "INVALID_EXECUTION_STATUS":
    case "PAUSE_NOT_ACKNOWLEDGED":
    case "RESPONSE_CHECKPOINT_FAILED":
    case "EXECUTION_CHECKPOINT_INVALID":
    case "EXECUTION_ALREADY_RUNNING":
      return 409;
    case "JOB_DISPATCH_FAILED":
      return 503;
    default:
      return 422;
  }
}

function getRequestedActionName(action: AgentExecutionControlAction, outcome: "requested" | "applied" | "rejected" | "outcome_unknown"): string {
  return `organization.agent_execution.${action}_${outcome}`;
}

export function createAgentExecutionControlPatchHandler(dependencies: AgentExecutionControlRouteDependencies) {
  return async function PATCH(
    request: Request,
    { params }: { params: Promise<RouteParams> },
  ): Promise<NextResponse> {
    const session = await Promise.resolve().then(dependencies.authenticate).catch(() => null);
    const userId = session?.user?.id;
    if (!userId) return errorResponse(401, "Unauthorized", "UNAUTHORIZED");

    const { orgId, agentId, executionId } = await params;
    const boundedBody = await readBoundedJsonBody(request);
    if (boundedBody.status === "too_large") {
      return errorResponse(413, "Execution control request exceeds the 2 KiB limit.", "PAYLOAD_TOO_LARGE");
    }
    const parsed = ExecutionControlSchema.safeParse(boundedBody.status === "ok" ? boundedBody.value : null);
    if (!parsed.success) {
      return NextResponse.json({
        error: "Choose pause, resume, or terminate and provide a reason no longer than 500 characters.",
        code: "VALIDATION_ERROR",
        details: parsed.error.flatten(),
      }, { status: 422, headers: { "Cache-Control": "no-store" } });
    }

    const { action, reason } = parsed.data;
    let membership: MembershipRecord | null;
    let seat: SeatRecord | null;
    let scopedExecution: ExecutionRecord | null;
    try {
      membership = await dependencies.findMembership(userId, orgId);
      if (!membership?.joinedAt) return errorResponse(403, "Access denied to this organization.", "FORBIDDEN");

      seat = await dependencies.findSeat(agentId, orgId);
      if (!seat) return errorResponse(404, "Agent seat not found.", "SEAT_NOT_FOUND");
      if (!canAccessAgentSeat(seat, userId, membership, true)) {
        return errorResponse(403, "Only the organization owner or an admin can control this execution.", "FORBIDDEN");
      }

      scopedExecution = await dependencies.findExecution(executionId, agentId);
      if (!scopedExecution) return errorResponse(404, "Execution not found.", "EXECUTION_NOT_FOUND");
    } catch (error) {
      dependencies.logError?.("scope_check_failed", {
        errorType: error instanceof Error ? error.name : "unknown",
        orgId,
        agentId,
        executionId,
      });
      return errorResponse(503, "Execution access could not be verified. Try again shortly.", "EXECUTION_SCOPE_UNAVAILABLE");
    }

    let auditEvent: { id: string };
    const requestedAt = new Date().toISOString();
    try {
      auditEvent = await dependencies.createAuditEvent({
        orgId,
        actorUserId: userId,
        action: getRequestedActionName(action, "requested"),
        targetType: "agent_execution",
        targetId: executionId,
        details: {
          requestedAction: action,
          statusBefore: scopedExecution.status,
          reason: reason ?? null,
          outcome: "requested",
          requestedAt,
        },
      });
    } catch (error) {
      dependencies.logError?.("audit_request_write_failed", {
        errorType: error instanceof Error ? error.name : "unknown",
        orgId,
        agentId,
        executionId,
      });
      return errorResponse(503, "The control request could not be recorded, so no action was applied.", "AUDIT_EVENT_UNAVAILABLE", {
        actionOutcome: "not_applied",
      });
    }

    try {
      const execution = action === "pause"
        ? await dependencies.pauseExecution(executionId, userId, reason)
        : action === "resume"
          ? await dependencies.resumeExecution(executionId, userId)
          : await dependencies.terminateExecution(executionId, userId, reason);

      let auditOutcomeRecorded = true;
      try {
        await dependencies.updateAuditEvent(auditEvent.id, {
          action: getRequestedActionName(action, "applied"),
          details: {
            requestedAction: action,
            statusBefore: scopedExecution.status,
            statusAfter: execution.status,
            reason: reason ?? null,
            outcome: "applied",
            requestedAt,
            completedAt: new Date().toISOString(),
          },
        });
      } catch (error) {
        auditOutcomeRecorded = false;
        dependencies.logError?.("audit_outcome_update_failed", {
          errorType: error instanceof Error ? error.name : "unknown",
          orgId,
          agentId,
          executionId,
        });
      }

      const message = action === "pause"
        ? execution.status === "pausing"
          ? `Pause requested. The worker checks control state every ${AGENT_EXECUTION_CONTROL_POLL_INTERVAL_MS / 1_000} seconds and aborts the active provider request after it observes the request. Provider work already processed may still be billed; resume reuses a saved response when available.`
          : "Execution paused before another provider call started."
        : action === "resume"
          ? "Execution resumed. A saved provider response is reused when available; otherwise the original input starts a new provider call. Aborted provider work may still incur charges."
          : execution.status === "terminating"
            ? `Termination requested. The worker checks control state every ${AGENT_EXECUTION_CONTROL_POLL_INTERVAL_MS / 1_000} seconds and aborts the active provider request after it observes the request. Provider work already processed may still be billed.`
            : "Execution terminated.";

      return NextResponse.json({
        executionId: execution.id,
        status: execution.status,
        pausedReason: execution.pausedReason,
        message,
        actionOutcome: "applied",
        auditEventId: auditEvent.id,
        auditOutcomeRecorded,
        ...(auditOutcomeRecorded ? {} : {
          auditWarning: "The execution control was applied, but its final status could not be written to the organization audit record.",
        }),
      }, { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) {
      const isCoordinatorRejection = error instanceof AgentCoordinatorError;
      const code = isCoordinatorRejection ? error.code : "EXECUTION_CONTROL_UNAVAILABLE";
      const auditOutcome = isCoordinatorRejection ? "rejected" : "outcome_unknown";
      let auditOutcomeRecorded = true;
      try {
        await dependencies.updateAuditEvent(auditEvent.id, {
          action: getRequestedActionName(action, auditOutcome),
          details: {
            requestedAction: action,
            statusBefore: scopedExecution.status,
            reason: reason ?? null,
            outcome: auditOutcome,
            errorCode: code,
            requestedAt,
            completedAt: new Date().toISOString(),
          },
        });
      } catch (auditError) {
        auditOutcomeRecorded = false;
        dependencies.logError?.("audit_rejection_update_failed", {
          errorType: auditError instanceof Error ? auditError.name : "unknown",
          orgId,
          agentId,
          executionId,
        });
      }

      if (error instanceof AgentCoordinatorError) {
        return errorResponse(statusForCoordinatorError(error), error.message, error.code, {
          actionOutcome: "rejected",
          auditEventId: auditEvent.id,
          auditOutcomeRecorded,
        });
      }

      dependencies.logError?.("control_action_failed", {
        errorType: error instanceof Error ? error.name : "unknown",
        orgId,
        agentId,
        executionId,
      });
      return errorResponse(
        503,
        "Execution control is temporarily unavailable. Refresh status before retrying.",
        code,
        { actionOutcome: "unknown", auditEventId: auditEvent.id, auditOutcomeRecorded },
      );
    }
  };
}
