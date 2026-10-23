/**
 * Governance telemetry backed only by persisted records.
 * Metrics without an auditable source remain null and carry an explicit reason.
 */

import { prisma } from '@/lib/prisma';

const RECEIPT_SAMPLE_SIZE = 100;

type ReceiptDuration = { durationMs: number | null };

export interface GovernanceMetricsSource {
  countDecisions(): Promise<number>;
  countAllowedDecisions(): Promise<number>;
  countAllowedDecisionsWithReceipt(): Promise<number>;
  countBlockedDecisions(): Promise<number>;
  countReceipts(): Promise<number>;
  countPassports(): Promise<number>;
  recentReceiptDurations(limit: number): Promise<ReceiptDuration[]>;
}

export interface GovernanceMetricsReport {
  timestamp: string;
  period: 'all_time';
  sampling: {
    receiptRowsRequested: number;
    receiptRowsReturned: number;
    receiptDurationsObserved: number;
  };
  metrics: {
    /** Null: the database does not persist enough evidence to establish passport validity per consequential action. */
    passportComplianceRate: number | null;
    /** Null: policy-decision start/end timestamps are not stored. */
    decisionLatencyP50Ms: number | null;
    /** Null: policy-decision start/end timestamps are not stored. */
    decisionLatencyP95Ms: number | null;
    /** Count of persisted DENY and REQUIRE_APPROVAL decisions. */
    blockedActionsCount: number;
    /** Null: no persisted cryptographic receipt-verification attempts/results exist. */
    receiptVerificationSuccessRate: number | null;
    /** Allowed decisions with at least one linked evidence receipt / allowed decisions. */
    allowedDecisionReceiptCoverageRate: number | null;
    /** Complement of allowedDecisionReceiptCoverageRate when its denominator is non-zero. */
    missingEvidenceRate: number | null;
    /** Nearest-rank percentiles over the most recent receipt duration observations. */
    receiptDurationP50Ms: number | null;
    receiptDurationP95Ms: number | null;
    /** Null: investigation start and completion events are not persisted. */
    meanTimeToInvestigateMins: number | null;
    /** Unknown until adapters publish independent runtime health evidence. */
    activeAdapterCoverage: {
      totalAdapters: null;
      verifiedAdapters: null;
      adapterNames: [];
    };
    /** Null: post-deploy conformance observations are not persisted. */
    conformanceFalsePositiveRate: number | null;
  };
  unavailableMetrics: Array<{ metric: string; reason: string }>;
  summary: {
    totalDecisions: number;
    totalAllowedDecisions: number;
    allowedDecisionsWithReceipt: number;
    totalReceipts: number;
    totalPassports: number;
  };
}

const prismaMetricsSource: GovernanceMetricsSource = {
  countDecisions: () => prisma.policyDecision.count(),
  countAllowedDecisions: () => prisma.policyDecision.count({ where: { decision: 'ALLOW' } }),
  countAllowedDecisionsWithReceipt: () => prisma.policyDecision.count({
    where: { decision: 'ALLOW', evidenceReceipts: { some: {} } },
  }),
  countBlockedDecisions: () => prisma.policyDecision.count({
    where: { decision: { in: ['DENY', 'REQUIRE_APPROVAL'] } },
  }),
  countReceipts: () => prisma.evidenceReceipt.count(),
  countPassports: () => prisma.agentPassport.count(),
  recentReceiptDurations: (limit) => prisma.evidenceReceipt.findMany({
    take: limit,
    orderBy: { createdAt: 'desc' },
    select: { durationMs: true },
  }),
};

function nearestRankPercentile(values: number[], percentile: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil(percentile * sorted.length) - 1);
  return sorted[index] ?? null;
}

export async function computeGovernanceMetrics(
  source: GovernanceMetricsSource = prismaMetricsSource,
): Promise<GovernanceMetricsReport> {
  const [totalDecisions, totalAllowedDecisions, allowedDecisionsWithReceipt, blockedActionsCount, totalReceipts, totalPassports, recentReceipts] = await Promise.all([
    source.countDecisions(),
    source.countAllowedDecisions(),
    source.countAllowedDecisionsWithReceipt(),
    source.countBlockedDecisions(),
    source.countReceipts(),
    source.countPassports(),
    source.recentReceiptDurations(RECEIPT_SAMPLE_SIZE),
  ]);

  const durations = recentReceipts
    .map((receipt) => receipt.durationMs)
    .filter((duration): duration is number => typeof duration === 'number' && Number.isInteger(duration) && duration >= 0);
  const receiptCoverage = totalAllowedDecisions > 0
    ? allowedDecisionsWithReceipt / totalAllowedDecisions
    : null;

  return {
    timestamp: new Date().toISOString(),
    period: 'all_time',
    sampling: {
      receiptRowsRequested: RECEIPT_SAMPLE_SIZE,
      receiptRowsReturned: recentReceipts.length,
      receiptDurationsObserved: durations.length,
    },
    metrics: {
      passportComplianceRate: null,
      decisionLatencyP50Ms: null,
      decisionLatencyP95Ms: null,
      blockedActionsCount,
      receiptVerificationSuccessRate: null,
      allowedDecisionReceiptCoverageRate: receiptCoverage,
      missingEvidenceRate: receiptCoverage === null ? null : 1 - receiptCoverage,
      receiptDurationP50Ms: nearestRankPercentile(durations, 0.5),
      receiptDurationP95Ms: nearestRankPercentile(durations, 0.95),
      meanTimeToInvestigateMins: null,
      activeAdapterCoverage: {
        totalAdapters: null,
        verifiedAdapters: null,
        adapterNames: [],
      },
      conformanceFalsePositiveRate: null,
    },
    unavailableMetrics: [
      { metric: 'passportComplianceRate', reason: 'Persisted data does not record a verified passport check for each consequential action.' },
      { metric: 'decisionLatencyP50Ms/decisionLatencyP95Ms', reason: 'Policy decisions do not store request-start and decision-complete timestamps.' },
      { metric: 'receiptVerificationSuccessRate', reason: 'Receipt verification attempts and outcomes are not persisted; COMPLETED is an execution outcome, not a verification result.' },
      { metric: 'meanTimeToInvestigateMins', reason: 'Incident investigation start and completion events are not persisted.' },
      { metric: 'activeAdapterCoverage', reason: 'No independent runtime adapter health evidence is persisted.' },
      { metric: 'conformanceFalsePositiveRate', reason: 'Post-deploy conformance checks are not persisted as a measurable cohort.' },
    ],
    summary: {
      totalDecisions,
      totalAllowedDecisions,
      allowedDecisionsWithReceipt,
      totalReceipts,
      totalPassports,
    },
  };
}
