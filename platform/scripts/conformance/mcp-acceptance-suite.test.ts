import test from "node:test";
import assert from "node:assert/strict";
import { runMcpAcceptanceSuite } from "./mcp-acceptance-suite";

test("mcp acceptance: all registered tools and companion manifests pass conformance", async () => {
  const result = await runMcpAcceptanceSuite();
  assert.equal(result.passed, true);
  assert.equal(result.manifestCouplingVerified, true);
  assert.ok(result.totalTools >= 50);
  assert.ok(result.totalAdapters >= 2);

  const unverified = result.results.filter((r) => r.conformanceState === "UNVERIFIED");
  assert.equal(unverified.length, 0, "No tools should be in UNVERIFIED state");
});
