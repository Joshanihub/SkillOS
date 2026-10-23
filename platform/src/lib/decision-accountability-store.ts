import "server-only";

import { unstable_cache } from "next/cache";
import { AI_CONFIDENCES, DEMO_DECISION_IDEMPOTENCY_PREFIX, MIN_REPORTED_OUTCOMES_FOR_RATE, type AiConfidence, type ReportedAccuracySummary } from "@/lib/decision-accountability";
import { prisma } from "@/lib/prisma";

export interface DecisionAccountabilitySummary {
  totalDecisions: number;
  comparedDecisions: number;
  alignedDecisions: number;
  overriddenDecisions: number;
  outcomesRecorded: number;
  pendingAiReviews: number;
  pendingHumanReviews: number;
  reportedAccuracyByConfidence: Record<AiConfidence, ReportedAccuracySummary>;
}

async function computeDecisionAccountabilitySummaryDirect(): Promise<DecisionAccountabilitySummary> {
  const [
    totalDecisions,
    comparedDecisions,
    alignedDecisions,
    overriddenDecisions,
    outcomesRecorded,
    pendingAiReviews,
    pendingHumanReviews,
    calibrationCounts,
  ] = await Promise.all([
    prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } } } }),
    prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, aiRecommendation: { not: null }, alignedWithAi: { not: null } } }),
    prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, alignedWithAi: true } }),
    prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, alignedWithAi: false } }),
    prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, outcomeRecordedAt: { not: null } } }),
    prisma.decisionRecord.count({
      where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, aiAccountabilityTriggered: true, reviewed: false },
    }),
    prisma.decisionRecord.count({
      where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, humanAccountabilityTriggered: true, reviewed: false },
    }),
    Promise.all(AI_CONFIDENCES.map(async (confidence) => {
      const [evaluatedOutcomes, correctOutcomes] = await Promise.all([
        prisma.decisionRecord.count({
          where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, aiRecommendation: { not: null }, aiConfidence: confidence, outcomeAiWasCorrect: { not: null } },
        }),
        prisma.decisionRecord.count({
          where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, aiRecommendation: { not: null }, aiConfidence: confidence, outcomeAiWasCorrect: true },
        }),
      ]);
      return [confidence, { evaluatedOutcomes, correctOutcomes }] as const;
    })),
  ]);

  const reportedAccuracyByConfidence = Object.fromEntries(
    calibrationCounts.map(([confidence, counts]) => {
      const state = counts.evaluatedOutcomes >= MIN_REPORTED_OUTCOMES_FOR_RATE
        ? "SUFFICIENT_REPORTED_OUTCOMES"
        : "INSUFFICIENT_REPORTED_OUTCOMES";
      return [confidence, {
        evaluatedReports: counts.evaluatedOutcomes,
        correctReports: counts.correctOutcomes,
        reportedAccuracyPercent: state === "SUFFICIENT_REPORTED_OUTCOMES"
          ? Math.round((counts.correctOutcomes / counts.evaluatedOutcomes) * 100)
          : null,
        state,
      }];
    }),
  ) as Record<AiConfidence, ReportedAccuracySummary>;

  return {
    totalDecisions,
    comparedDecisions,
    alignedDecisions,
    overriddenDecisions,
    outcomesRecorded,
    pendingAiReviews,
    pendingHumanReviews,
    reportedAccuracyByConfidence,
  };
}

const getCachedAccountabilitySummary = unstable_cache(
  computeDecisionAccountabilitySummaryDirect,
  ["decision-accountability-summary"],
  { tags: ["decision-accountability-summary"], revalidate: 300 }
);

/**
 * Reads aggregate accountability metrics with tagged caching to eliminate database latency
 * across the 13 aggregate count queries.
 */
export async function getDecisionAccountabilitySummary(): Promise<DecisionAccountabilitySummary> {
  return getCachedAccountabilitySummary();
}
