/**
 * Public MCP conformance inventory.
 *
 * Tool registration is not evidence that the security, tenancy, provider and
 * failure-mode checks passed. This endpoint reports UNVERIFIED until a
 * run-specific conformance result is recorded by the release suite.
 */

import { NextResponse } from "next/server";
import {
  MCP_ADAPTERS,
  MCP_TOOL_DESCRIPTIONS,
  MCP_TOOL_NAMES,
  type ConformanceStatus,
} from "@/lib/mcp-conformance-inventory";

export const dynamic = "force-dynamic";

const UNVERIFIED_CHECKS = {
  authentication: "UNVERIFIED",
  sideEffectDeclared: "UNVERIFIED",
  evidenceEmitted: "UNVERIFIED",
  unavailableHandled: "UNVERIFIED",
  policyDecisionRecorded: "UNVERIFIED",
} as const satisfies Record<string, ConformanceStatus>;

function entry(name: string, description: string) {
  return {
    name,
    description,
    authRequirement: "UNVERIFIED",
    sideEffectClass: "UNVERIFIED",
    providerDependencies: null,
    evidenceCaptured: null,
    status: "UNVERIFIED" as const,
    checks: UNVERIFIED_CHECKS,
    lastVerifiedAt: null,
    notes: "Declared in the conformance inventory; no passing run-specific conformance evidence is recorded.",
  };
}

export async function GET(): Promise<NextResponse> {
  const tools = MCP_TOOL_NAMES.map((name) => entry(name, MCP_TOOL_DESCRIPTIONS[name]));
  const adapters = MCP_ADAPTERS.map((name) => entry(
    name,
    name === "github"
      ? "GitHub connector integration; provider operations require owner credentials and policy checks."
      : "OIDC bridge adapter; provider and cross-tenant conformance evidence is not recorded here.",
  ));
  const total = tools.length + adapters.length;

  return NextResponse.json({
    specVersion: "1.0.0",
    generatedAt: new Date().toISOString(),
    summary: {
      total,
      verified: 0,
      partial: 0,
      unavailable: 0,
      unverified: total,
      overallStatus: "UNVERIFIED" as const,
    },
    evidencePolicy: "Only a recorded, passing conformance run can set VERIFIED. Registration, unit-test existence, and generic audit receipts do not qualify.",
    tools,
    adapters,
    releaseEvidence: {
      receiptId: null,
      policyHash: null,
      outcome: null,
      verifiedDeployment: false,
      note: "No deployment evidence is asserted by this conformance inventory.",
    },
  }, {
    headers: {
      "Cache-Control": "public, max-age=30, stale-while-revalidate=120",
      "X-Conformance-Spec-Version": "1.0.0",
    },
  });
}
