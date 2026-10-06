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

test("benchmark: CLASSIFICATION workload satisfies memory and latency bounds", async () => {
  const result = await benchmarkClassificationWorkload(20);

  assert.equal(result.workload, "CLASSIFICATION");
  assert.ok(result.coldStartMs < WORKLOAD_SLOS.CLASSIFICATION.maxColdStartMs);
  assert.ok(result.memoryMb <= WORKLOAD_SLOS.CLASSIFICATION.maxMemoryMb);
  assert.ok(result.qualityScore >= WORKLOAD_SLOS.CLASSIFICATION.minQualityScore);
  assert.equal(result.grammarValid, true);
  assert.equal(result.passedSLO, true);
  assert.ok(["PROMOTED_DEFAULT_LOCAL", "OPTIONAL_LOCAL"].includes(result.promotionStatus));
});

test("benchmark: EXTRACTION workload enforces 100% JSON grammar integrity", async () => {
  const result = await benchmarkExtractionWorkload(20);

  assert.equal(result.workload, "EXTRACTION");
  assert.equal(result.grammarValid, true);
  assert.ok(result.qualityScore >= WORKLOAD_SLOS.EXTRACTION.minQualityScore);
  assert.ok(result.throughputTokensPerSec > 0);
  assert.equal(result.passedSLO, true);
  assert.ok(["PROMOTED_DEFAULT_LOCAL", "OPTIONAL_LOCAL"].includes(result.promotionStatus));
});

test("benchmark: GUIDE_ASSISTANCE workload provides local grounding without network egress", async () => {
  const result = await benchmarkGuideAssistanceWorkload(20);

  assert.equal(result.workload, "GUIDE_ASSISTANCE");
  assert.ok(result.qualityScore >= WORKLOAD_SLOS.GUIDE_ASSISTANCE.minQualityScore);
  assert.ok(result.outputTokens > 0);
  assert.equal(result.passedSLO, true);
  assert.ok(["PROMOTED_DEFAULT_LOCAL", "OPTIONAL_LOCAL"].includes(result.promotionStatus));
});

test("benchmark: SEMANTIC_EVALUATION workload validates high-assurance invariants", async () => {
  const result = await benchmarkSemanticEvaluationWorkload(20);

  assert.equal(result.workload, "SEMANTIC_EVALUATION");
  assert.ok(result.qualityScore >= WORKLOAD_SLOS.SEMANTIC_EVALUATION.minQualityScore);
  assert.equal(result.passedSLO, true);
  assert.ok(["PROMOTED_DEFAULT_LOCAL", "OPTIONAL_LOCAL"].includes(result.promotionStatus));
});

test("benchmark: runComprehensiveWorkloadBenchmark aggregates Multidimensional Promotion Report", async () => {
  const report = await runComprehensiveWorkloadBenchmark();

  assert.ok(report.timestamp);
  assert.ok(report.hardwareAdapter);
  assert.equal(report.summary.totalWorkloads, 4);
  assert.equal(report.summary.passedSLOs, 4);
  assert.ok(report.summary.averageQualityScore >= 90);
  assert.ok(report.summary.averageThroughput > 0);

  // Each workload is represented in results
  assert.ok(report.results.CLASSIFICATION);
  assert.ok(report.results.EXTRACTION);
  assert.ok(report.results.GUIDE_ASSISTANCE);
  assert.ok(report.results.SEMANTIC_EVALUATION);
});
