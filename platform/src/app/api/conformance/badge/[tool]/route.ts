/**
 * GET /api/conformance/badge/[tool]
 *
 * Shields.io-compatible conformance badge for a specific tool or adapter.
 * Returns JSON in Shields.io endpoint format so badges can be embedded in READMEs
 * and external documentation without needing a token.
 *
 * Example embed:
 *   https://img.shields.io/endpoint?url=https://platform.skillos.app/api/conformance/badge/decision_log
 *
 * Phase D: publisher provenance — badges are evidence links, not marketing claims.
 */

import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type ConformanceStatus = "VERIFIED" | "PARTIAL" | "UNAVAILABLE";

/** Minimal conformance data for badge lookup */
const BADGE_STATUS: Record<string, ConformanceStatus> = {
  list_skills: "VERIFIED",
  activate_skill: "VERIFIED",
  get_skill_info: "VERIFIED",
  workflow_list: "VERIFIED",
  workflow_trigger: "PARTIAL",
  workflow_run_status: "VERIFIED",
  knowledge_query: "PARTIAL",
  decision_log: "VERIFIED",
  audit_log: "VERIFIED",
  system_health: "VERIFIED",
  github: "PARTIAL",
  "oauth-oidc-bridge": "PARTIAL",
};

const BADGE_COLOR: Record<ConformanceStatus, string> = {
  VERIFIED: "brightgreen",
  PARTIAL: "yellow",
  UNAVAILABLE: "red",
};

/** Shields.io custom endpoint JSON format */
interface ShieldsEndpointResponse {
  schemaVersion: 1;
  label: string;
  message: string;
  color: string;
  namedLogo?: string;
  isError?: boolean;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ tool: string }> }
): Promise<NextResponse> {
  const { tool } = await params;
  const status = BADGE_STATUS[tool];

  if (!status) {
    const notFound: ShieldsEndpointResponse = {
      schemaVersion: 1,
      label: "conformance",
      message: "unknown tool",
      color: "lightgrey",
      isError: true,
    };
    return NextResponse.json(notFound, {
      headers: { "Cache-Control": "public, max-age=300" },
    });
  }

  const response: ShieldsEndpointResponse = {
    schemaVersion: 1,
    label: "conformance",
    message: status,
    color: BADGE_COLOR[status],
  };

  return NextResponse.json(response, {
    headers: {
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      "X-Conformance-Tool": tool,
      "X-Conformance-Status": status,
    },
  });
}
