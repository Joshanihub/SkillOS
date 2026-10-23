import test from "node:test";
import assert from "node:assert/strict";
import { evaluateToolConformance } from "./conformance-runner";

test("conformance declarations cannot create verified behavior or a numeric score", async () => {
  const receipt = await evaluateToolConformance({
    name: "sample-tool",
    authRequirement: "session",
    sideEffectClass: "financial",
    hasEvidence: true,
    handlesUnavailable: true,
    recordsPolicy: true,
  });

  assert.equal(receipt.overallStatus, "UNVERIFIED");
  assert.deepEqual(Object.values(receipt.checks), Array(5).fill("UNAVAILABLE"));
  assert.equal(receipt.evidence.executionAttempted, false);
  assert.equal(receipt.evidence.providerReachabilityChecked, false);
  assert.equal(receipt.evidence.tenantIsolationChecked, false);
  assert.equal(receipt.metrics.evaluatedChecks, 0);
  assert.equal(receipt.metrics.conformanceScore, null);
  assert.match(receipt.digestMeaning, /not proof of behavior/i);
  assert.match(receipt.declarationDigest, /^[a-f0-9]{64}$/);
});

test("conformance declaration rejects an empty tool name", async () => {
  await assert.rejects(evaluateToolConformance({ name: "  " }), TypeError);
});
