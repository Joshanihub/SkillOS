import assert from 'node:assert/strict';
import test from 'node:test';
import { computeGovernanceMetrics, type GovernanceMetricsSource } from './metrics';

function createMetricsSource(overrides: Partial<GovernanceMetricsSource> = {}): GovernanceMetricsSource {
  return {
    countDecisions: async () => 12,
    countAllowedDecisions: async () => 8,
    countAllowedDecisionsWithReceipt: async () => 6,
    countBlockedDecisions: async () => 4,
    countReceipts: async () => 7,
    countPassports: async () => 3,
    recentReceiptDurations: async () => [
      { durationMs: 0 },
      { durationMs: 100 },
      { durationMs: 400 },
      { durationMs: null },
    ],
    ...overrides,
  };
}

test('governance metrics report persisted counts and measured receipt duration percentiles', async () => {
  const report = await computeGovernanceMetrics(createMetricsSource());

  assert.equal(report.summary.totalDecisions, 12);
  assert.equal(report.summary.totalAllowedDecisions, 8);
  assert.equal(report.summary.allowedDecisionsWithReceipt, 6);
  assert.equal(report.metrics.allowedDecisionReceiptCoverageRate, 0.75);
  assert.equal(report.metrics.missingEvidenceRate, 0.25);
  assert.equal(report.metrics.blockedActionsCount, 4);
  assert.equal(report.metrics.receiptDurationP50Ms, 100);
  assert.equal(report.metrics.receiptDurationP95Ms, 400);
  assert.equal(report.metrics.passportComplianceRate, null);
  assert.equal(report.metrics.receiptVerificationSuccessRate, null);
  assert.equal(report.metrics.activeAdapterCoverage.verifiedAdapters, null);
  assert.equal(report.sampling.receiptDurationsObserved, 3);
});

test('metrics stay inconclusive when there are no records instead of claiming perfect rates', async () => {
  const source = createMetricsSource({
    countDecisions: async () => 0,
    countAllowedDecisions: async () => 0,
    countAllowedDecisionsWithReceipt: async () => 0,
    countBlockedDecisions: async () => 0,
    countReceipts: async () => 0,
    countPassports: async () => 0,
    recentReceiptDurations: async () => [],
  });

  const report = await computeGovernanceMetrics(source);

  assert.equal(report.metrics.allowedDecisionReceiptCoverageRate, null);
  assert.equal(report.metrics.missingEvidenceRate, null);
  assert.equal(report.metrics.receiptDurationP50Ms, null);
  assert.equal(report.metrics.receiptDurationP95Ms, null);
  assert.equal(report.metrics.conformanceFalsePositiveRate, null);
});

test('metrics propagate a data-source failure rather than converting it into zero', async () => {
  const source = createMetricsSource({
    countDecisions: async () => { throw new Error('database unavailable'); },
  });

  await assert.rejects(computeGovernanceMetrics(source), /database unavailable/);
});
