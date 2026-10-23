import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { MCP_ADAPTERS, MCP_TOOL_NAMES } from "../../../../lib/mcp-conformance-inventory";
import { GET } from "./route";
import { GET as getBadge } from "../badge/[tool]/route";

test("conformance inventory does not convert registration into verification", async () => {
  const response = await GET();
  const matrix = await response.json();
  const entries = [...matrix.tools, ...matrix.adapters];
  const inventorySize = MCP_TOOL_NAMES.length + MCP_ADAPTERS.length;

  assert.equal(response.status, 200);
  assert.equal(matrix.summary.total, inventorySize);
  assert.equal(matrix.summary.verified, 0);
  assert.equal(matrix.summary.unverified, inventorySize);
  assert.equal(matrix.summary.overallStatus, "UNVERIFIED");
  assert.equal(entries.every((entry) => entry.status === "UNVERIFIED"), true);
  assert.equal(entries.every((entry) => entry.lastVerifiedAt === null), true);
  assert.equal(entries.every((entry) => entry.providerDependencies === null), true);
  assert.equal(entries.every((entry) => entry.evidenceCaptured === null), true);
  assert.deepEqual(matrix.releaseEvidence, {
    receiptId: null,
    policyHash: null,
    outcome: null,
    verifiedDeployment: false,
    note: "No deployment evidence is asserted by this conformance inventory.",
  });
});

test("known MCP tool badge is grey until a passing conformance run is recorded", async () => {
  const response = await getBadge(new NextRequest("https://skillos.test/api/conformance/badge/list_skills"), {
    params: Promise.resolve({ tool: "list_skills" }),
  });
  const badge = await response.json();

  assert.equal(response.status, 200);
  assert.equal(badge.message, "UNVERIFIED");
  assert.equal(badge.color, "lightgrey");
  assert.equal(response.headers.get("X-Conformance-Status"), "UNVERIFIED");
});

test("unknown tool badge returns 404 instead of an unknown success color", async () => {
  const response = await getBadge(new NextRequest("https://skillos.test/api/conformance/badge/not_a_tool"), {
    params: Promise.resolve({ tool: "not_a_tool" }),
  });
  const badge = await response.json();

  assert.equal(response.status, 404);
  assert.equal(badge.isError, true);
  assert.equal(badge.color, "lightgrey");
});
