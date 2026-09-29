import "server-only";

import { unstable_cache } from "next/cache";
import { AI_CONFIDENCES, DEMO_DECISION_IDEMPOTENCY_PREFIX, type AiConfidence, type CalibrationSummary } from "@/lib/decision-accountability";
import { prisma } from "@/lib/prisma";

export interface DecisionAccountabilitySummary {
  totalDecisions: number;
  alignedDecisions: number;
  overriddenDecisions: number;
  outcomesRecorded: number;
  pendingAiReviews: number;
  pendingHumanReviews: number;
  calibration: Record<AiConfidence, CalibrationSummary>;
}

async function computeDecisionAccountabilitySummaryDirect(): Promise<DecisionAccountabilitySummary> {
  const [
    totalDecisions,
    alignedDecisions,
    outcomesRecorded,
    pendingAiReviews,
    pendingHumanReviews,
    calibrationCounts,
  ] = await Promise.all([
    prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } } } }),
    prisma.decisionRecord.count({ where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, alignedWithAi: true } }),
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
          where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, aiConfidence: confidence, outcomeAiWasCorrect: { not: null } },
        }),
        prisma.decisionRecord.count({
          where: { idempotencyKey: { not: { startsWith: DEMO_DECISION_IDEMPOTENCY_PREFIX } }, aiConfidence: confidence, outcomeAiWasCorrect: true },
        }),
      ]);
      return [confidence, { evaluatedOutcomes, correctOutcomes }] as const;
    })),
  ]);

  const calibration = Object.fromEntries(
    calibrationCounts.map(([confidence, counts]) => {
      const state = counts.evaluatedOutcomes >= 50 ? "CALIBRATED" : "INSUFFICIENT_EVIDENCE";
      return [confidence, {
        ...counts,
        accuracyPercent: state === "CALIBRATED"
          ? Math.round((counts.correctOutcomes / counts.evaluatedOutcomes) * 100)
          : null,
        state,
      }];
    }),
  ) as Record<AiConfidence, CalibrationSummary>;

  return {
    totalDecisions,
    alignedDecisions,
    overriddenDecisions: totalDecisions - alignedDecisions,
    outcomesRecorded,
    pendingAiReviews,
    pendingHumanReviews,
    calibration,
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
