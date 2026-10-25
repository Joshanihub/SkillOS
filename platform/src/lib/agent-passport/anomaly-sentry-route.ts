import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  evaluateAgentExecutionAnomalies,
  type AgentExecutionAnomalyCounts,
} from "./anomaly-sentry";

const AgentIdSchema = z.string().trim().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);

export interface AnomalySentrySession {
  user?: { id?: string | null } | null;
}

export interface AnomalySentryRouteDependencies {
  authenticate: () => Promise<AnomalySentrySession | null>;
  findAccessibleAgent: (agentId: string, userId: string) => Promise<{ id: string } | null>;
  readExecutionCounts: (agentId: string, evaluatedAt: Date) => Promise<AgentExecutionAnomalyCounts>;
  logError?: (event: string, requestId: string, errorType: string) => void;
  now?: () => Date;
}

function makeRequestId(): string {
  return randomUUID();
}

function errorResponse(
  status: number,
  code: string,
  error: string,
  requestId: string,
  headers: Record<string, string> = {},
): NextResponse {
  return NextResponse.json(
    { error, code, requestId },
    { status, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId, ...headers } },
  );
}

function safeLog(
  dependencies: AnomalySentryRouteDependencies,
  event: string,
  requestId: string,
  error: unknown,
): void {
  const errorType = error instanceof Error ? error.name : "unknown";
  if (dependencies.logError) {
    dependencies.logError(event, requestId, errorType);
    return;
  }
  console.error(JSON.stringify({
    component: "agent-passport.anomaly-sentry",
    event,
    requestId,
    errorType,
  }));
}

export function createAnomalySentryGetHandler(dependencies: AnomalySentryRouteDependencies) {
  return async function GET(request: Request): Promise<NextResponse> {
    const requestId = makeRequestId();

    let session: AnomalySentrySession | null;
    try {
      session = await dependencies.authenticate();
    } catch (error) {
      safeLog(dependencies, "authentication_check_failed", requestId, error);
      return errorResponse(503, "AUTHENTICATION_UNAVAILABLE", "Authentication could not be checked. Retry shortly.", requestId);
    }
    const userId = session?.user?.id;
    if (!userId) return errorResponse(401, "UNAUTHORIZED", "Sign in to inspect this agent.", requestId);

    const rawAgentId = new URL(request.url).searchParams.get("agentId");
    const parsedAgentId = AgentIdSchema.safeParse(rawAgentId);
    if (!parsedAgentId.success) {
      return errorResponse(400, "INVALID_AGENT_ID", "Provide a valid agentId query parameter.", requestId);
    }
    const agentId = parsedAgentId.data;

    try {
      const seat = await dependencies.findAccessibleAgent(agentId, userId);
      if (!seat) return errorResponse(404, "AGENT_NOT_FOUND", "Agent seat not found.", requestId);
    } catch (error) {
      safeLog(dependencies, "agent_access_check_failed", requestId, error);
      return errorResponse(503, "AGENT_ACCESS_UNAVAILABLE", "Agent access could not be checked. Retry shortly.", requestId);
    }

    const evaluatedAt = dependencies.now?.() ?? new Date();
    try {
      const counts = await dependencies.readExecutionCounts(agentId, evaluatedAt);
      const assessment = evaluateAgentExecutionAnomalies(agentId, counts, evaluatedAt);
      return NextResponse.json(assessment, {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
          "X-Request-Id": requestId,
          Vary: "Cookie",
        },
      });
    } catch (error) {
      safeLog(dependencies, "execution_metrics_query_failed", requestId, error);
      return errorResponse(503, "ANOMALY_EVIDENCE_UNAVAILABLE", "Execution history could not be analyzed. Retry shortly.", requestId);
    }
  };
}

export function createAnomalySentryPostHandler() {
  return async function POST(_request: Request): Promise<NextResponse> {
    const requestId = makeRequestId();
    return errorResponse(
      405,
      "READ_ONLY_ENDPOINT",
      "This endpoint is read-only. Execution telemetry is recorded by the platform during agent runs.",
      requestId,
      { Allow: "GET" },
    );
  };
}
