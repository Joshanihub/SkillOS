import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateWorkloadPromotion,
  WORKLOAD_SLO_THRESHOLDS,
} from "./promotion-gate";

test("client-submitted perfect metrics never promote local inference", async () => {
  const verdict = await evaluateWorkloadPromotion({
    workloadName: "classification",
    hasHardwareAcceleration: true,
    availableMemoryMb: 16_000,
    coldStartLatencyMs: 100,
    sustainedThroughputTokensPerSec: 1_000,
    thermalStabilityRisePct: 0,
    structuredOutputSuccessPct: 100,
    taskQualityParityPct: 100,
    inferenceFailureRatePct: 0,
  });

  assert.equal(verdict.stage, "EXPERIMENTAL");
  assert.equal(verdict.allSLOsMet, false);
  assert.equal(verdict.score, null);
  assert.equal(verdict.evidenceStatus, "UNVERIFIED_CLIENT_SUBMITTED");
  assert.ok(verdict.dimensions.every((dimension) => dimension.status === "UNVERIFIED"));
  assert.equal(WORKLOAD_SLO_THRESHOLDS.status, "UNVALIDATED_TARGETS");
  assert.match(verdict.digestMeaning, /not measurement verification/i);
});
