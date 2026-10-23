import assert from "node:assert/strict";
import test from "node:test";
import { AutonomousEngine, SyntheticBenchmarkGenerationError } from "./autonomous";

const unavailableCaller = async (): Promise<{ output: string }> => { throw new Error("provider unavailable"); };
const emptyGrounder = { retrieveAndTag: async () => ({ query: "", items: [], taggedClaims: [], primaryState: "UNKNOWN" as const, overallAuthorityScore: 0, retrievedAt: "2026-09-24T00:00:00.000Z" }) };

test("execution feedback refuses to persist without a user owner", async () => {
  await assert.rejects(
    () => AutonomousEngine.processExecutionFeedback({ userId: "", skillName: "support", success: false }),
    /user ID is required/,
  );
});

test("benchmark generation never fabricates a fallback when its provider is unavailable", async () => {
  await assert.rejects(
    () => AutonomousEngine.generateSyntheticBenchmark("support", "missing citation", unavailableCaller, emptyGrounder),
    SyntheticBenchmarkGenerationError,
  );
});

test("continuous validation treats unavailable provider evidence as inconclusive", async () => {
  const report = await AutonomousEngine.triggerContinuousValidation("support", unavailableCaller);
  assert.equal(report.status, "INCONCLUSIVE");
  assert.equal(report.passed, 0);
  assert.equal(report.failed, 0);
  assert.equal(report.inconclusive, 3);
});

test("continuous validation only passes explicit provider PASS results", async () => {
  const report = await AutonomousEngine.triggerContinuousValidation("support", async () => ({ output: JSON.stringify({ result: "PASS", note: "verified" }) }));
  assert.equal(report.status, "PASS");
  assert.equal(report.passed, 3);
  assert.equal(report.inconclusive, 0);
});

test("continuous validation treats malformed provider output as inconclusive rather than pass", async () => {
  const report = await AutonomousEngine.triggerContinuousValidation("support", async () => ({ output: JSON.stringify({ note: "missing result" }) }));
  assert.equal(report.status, "INCONCLUSIVE");
  assert.equal(report.passed, 0);
  assert.equal(report.inconclusive, 3);
});
