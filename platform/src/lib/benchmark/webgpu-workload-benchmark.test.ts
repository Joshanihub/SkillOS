import test from "node:test";
import assert from "node:assert/strict";
import {
  benchmarkClassificationWorkload,
  benchmarkExtractionWorkload,
  benchmarkGuideAssistanceWorkload,
  benchmarkSemanticEvaluationWorkload,
  runComprehensiveWorkloadBenchmark,
  WORKLOAD_SLOS,
} from "./webgpu-workload-benchmark";

test("benchmark targets remain explicitly unvalidated until representative evaluation exists", () => {
  for (const target of Object.values(WORKLOAD_SLOS)) {
    assert.equal(target.status, "UNVALIDATED_TARGET");
    assert.ok(target.minimumEvaluationSamples >= 100);
  }
});

test("benchmark workloads report unavailable instead of fabricated results in Node", async () => {
  const results = await Promise.all([
    benchmarkClassificationWorkload(),
    benchmarkExtractionWorkload(),
    benchmarkGuideAssistanceWorkload(),
    benchmarkSemanticEvaluationWorkload(),
  ]);

  for (const result of results) {
    assert.equal(result.executionMode, "unavailable");
    assert.equal(result.sampleCount, 0);
    assert.equal(result.qualityScore, null);
    assert.equal(result.inferenceLatencyMs, null);
    assert.equal(result.passedSLO, false);
    assert.equal(result.promotionStatus, "EXPERIMENTAL");
    assert.ok(result.findings.some((finding) => finding.includes("did not run a model")));
  }
});

test("benchmark summary never promotes a model from four small fixtures", async () => {
  const report = await runComprehensiveWorkloadBenchmark();

  assert.ok(report.timestamp);
  assert.equal(report.overallPromotionCandidate, false);
  assert.equal(report.promotionEligibility, "NOT_ESTABLISHED");
  assert.equal(report.summary.totalWorkloads, 4);
  assert.equal(report.summary.passedSLOs, 0);
  assert.ok(report.results.CLASSIFICATION);
  assert.ok(report.results.EXTRACTION);
  assert.ok(report.results.GUIDE_ASSISTANCE);
  assert.ok(report.results.SEMANTIC_EVALUATION);
});
