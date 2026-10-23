/** Shields.io-compatible badge backed by the canonical MCP inventory. */

import { NextRequest, NextResponse } from "next/server";
import { MCP_ADAPTERS, MCP_TOOL_NAMES } from "@/lib/mcp-conformance-inventory";

export const dynamic = "force-dynamic";

interface ShieldsEndpointResponse {
  schemaVersion: 1;
  label: string;
  message: string;
  color: string;
  isError?: boolean;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ tool: string }> },
): Promise<NextResponse> {
  const { tool } = await params;
  const known = MCP_TOOL_NAMES.includes(tool as (typeof MCP_TOOL_NAMES)[number])
    || MCP_ADAPTERS.includes(tool as (typeof MCP_ADAPTERS)[number]);

  const response: ShieldsEndpointResponse = {
    schemaVersion: 1,
    label: "conformance",
    message: known ? "UNVERIFIED" : "unknown tool",
    color: "lightgrey",
    ...(known ? {} : { isError: true }),
  };

  return NextResponse.json(response, {
    status: known ? 200 : 404,
    headers: {
      "Cache-Control": "public, max-age=30, stale-while-revalidate=120",
      "X-Conformance-Tool": tool,
      "X-Conformance-Status": known ? "UNVERIFIED" : "UNKNOWN",
    },
  });
}
