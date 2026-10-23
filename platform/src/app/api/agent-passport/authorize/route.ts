import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@/lib/agent-passport/policy";
import type { AuthorizationRequest } from "@/lib/agent-passport/types";
import { getTrustedRequestIp } from "@/lib/agent-passport/constraints";

export const dynamic = "force-dynamic";

/**
 * Capability Decision API — Phase B, item 3
 *
 * Every agent invokes this narrow, typed endpoint before a consequential tool call.
 * This endpoint never returns a generic boolean. Callers receive one of:
 *   ALLOW             → execution grant attached; adapter must honour it
 *   DENY              → blocked; do not proceed
 *   REQUIRE_APPROVAL  → human gate opened; poll /api/approvals/{id}
 *   INCONCLUSIVE      → insufficient evidence; default-block applies
 *
 * Design principles enforced here:
 *   - INCONCLUSIVE is treated as a block, not a pass (fail-closed)
 *   - No grant is issued without a valid, non-revoked, in-scope passport
 *   - Every decision is recorded to the AdminAuditLog via authorize()
 *   - Latency budget: p50 < 50ms (local verification path)
 */

const authorizeBodySchema = z.object({
  /** Signed Agent Passport JWT */
  passport: z.string().min(10, "Passport token is required."),

  /** Capability being requested (domain.action format) */
  capability: z.string().trim().min(1).max(128).regex(
    /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/,
    "Capability must be in domain.action format (e.g. repository.read)",
  ),

  /** Target resource scope */
  resource: z.string().trim().min(1).max(256),

  /** Human-readable intent — stored in audit trail */
  intent: z.string().trim().min(1).max(1_000),

  /** Optional context (IP, UA, etc.) — not used for the decision itself */
  context: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  // Parse and validate body before any auth or DB work
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { decision: "INCONCLUSIVE", reason: "Request body is not valid JSON.", code: "INVALID_BODY" },
      { status: 400 },
    );
  }

  const parsed = authorizeBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { decision: "INCONCLUSIVE", reason: parsed.error.issues[0]?.message ?? "Invalid request.", code: "INVALID_BODY" },
      { status: 400 },
    );
  }

  const authRequest: AuthorizationRequest = {
    passport: parsed.data.passport,
    capability: parsed.data.capability,
    resource: parsed.data.resource,
    intent: parsed.data.intent,
    context: parsed.data.context,
  };

  const policyContext = {
    requestIp: getTrustedRequestIp(request.headers),
    userAgent: request.headers.get("user-agent") ?? undefined,
    timestamp: new Date(),
  };

  try {
    const response = await authorize(authRequest, policyContext);

    // Surface the decision to the caller with appropriate HTTP status
    // ALLOW → 200, DENY/INCONCLUSIVE → 403, REQUIRE_APPROVAL → 202
    let status = 200;
    if (response.decision === "DENY" || response.decision === "INCONCLUSIVE") status = 403;
    if (response.decision === "REQUIRE_APPROVAL") status = 202;

    return NextResponse.json(response, {
      status,
      headers: {
        // No caching — every authorization decision is time-sensitive
        "Cache-Control": "no-store",
        // Surface decision in header for proxy/middleware inspection without body parse
        "X-Authorization-Decision": response.decision,
      },
    });
  } catch (error) {
    // Any uncaught error in the policy engine defaults to INCONCLUSIVE, not ALLOW.
    // Fail-closed: unknown states block execution.
    console.error("[agent-passport/authorize] Unhandled policy error:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json(
      {
        decision: "INCONCLUSIVE",
        reason: "Policy engine encountered an unexpected error. Execution blocked by default.",
        code: "POLICY_ENGINE_ERROR",
        timestamp: new Date().toISOString(),
      },
      {
        status: 500,
        headers: { "Cache-Control": "no-store", "X-Authorization-Decision": "INCONCLUSIVE" },
      },
    );
  }
}

/**
 * GET /api/agent-passport/authorize
 *
 * Returns the supported capabilities and schema for this endpoint.
 * Used by SDK clients and documentation tooling.
 */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    endpoint: "/api/agent-passport/authorize",
    version: "1.0.0",
    description: "Capability Decision API. Issues typed authorization decisions before consequential agent tool calls.",
    decisions: ["ALLOW", "DENY", "REQUIRE_APPROVAL", "INCONCLUSIVE"],
    defaultOnError: "INCONCLUSIVE",
    failBehaviour: "closed — INCONCLUSIVE and errors block execution",
    requiredFields: ["passport", "capability", "resource", "intent"],
    capabilityFormat: "domain.action (e.g. repository.read, creative.generate, financial.transfer)",
  });
}
