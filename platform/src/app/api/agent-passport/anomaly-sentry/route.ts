import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isConfiguredAdmin } from "@/lib/admin-access";
import {
  recordAgentActivity,
  evaluateAgentBehavior,
  type BaselineProfile,
} from "@/lib/agent-passport/anomaly-sentry";

export const dynamic = "force-dynamic";

const evaluateRequestSchema = z.object({
  agentId: z.string().min(1),
  capability: z.string().optional(),
  resource: z.string().optional(),
  status: z.enum(["SUCCESS", "FAILED", "BLOCKED"]).optional(),
});

/**
 * GET /api/agent-passport/anomaly-sentry?agentId=...
 *
 * Evaluates current behavior against established baselines and returns anomaly score.
 */
export async function GET(req: NextRequest) {
  const agentId = req.nextUrl.searchParams.get("agentId");
  if (!agentId) {
    return NextResponse.json({ error: "Missing agentId parameter" }, { status: 400 });
  }

  // Baseline reference for agent
  const defaultBaseline: BaselineProfile = {
    agentId,
    allowedCapabilities: new Set(["repository.read", "repository.write", "code_review", "mcp.list_skills"]),
    meanCallsPerMinute: 10,
    sigmaCallsPerMinute: 5,
    trustedResourcePrefixes: ["repository:skillos/", "project:", "mcp:"],
  };

  const assessment = evaluateAgentBehavior(agentId, defaultBaseline);

  return NextResponse.json(
    {
      ...assessment,
      evaluatedAt: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * POST /api/agent-passport/anomaly-sentry
 *
 * Ingests a new activity telemetry point into the sliding window.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = evaluateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid telemetry payload", issues: parsed.error.issues }, { status: 400 });
  }

  const { agentId, capability = "generic.action", resource = "project:default", status = "SUCCESS" } = parsed.data;

  recordAgentActivity({
    agentId,
    capability,
    resource,
    timestamp: Date.now(),
    status,
  });

  return NextResponse.json({
    recorded: true,
    agentId,
    timestamp: Date.now(),
  });
}
