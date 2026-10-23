import { z } from "zod";

export const DECISION_TYPES = [
  "SKILL_RETIREMENT",
  "SECURITY_INCIDENT",
  "PARTNER_AGREEMENT",
  "ROADMAP_CHANGE",
  "CONSTITUTIONAL_AMENDMENT",
  "SKILL_PUBLICATION",
  "BOARDROOM_VERDICT",
  "EVIDENCE_REVIEW",
  "OVERRIDE",
] as const;

export const AI_RECOMMENDATIONS = ["APPROVE", "REJECT", "MODIFY", "DEFER"] as const;
export const HUMAN_DECISIONS = ["APPROVED", "REJECTED", "MODIFIED", "DEFERRED"] as const;
export const AI_CONFIDENCES = ["HIGH", "MEDIUM", "LOW"] as const;
export const DEMO_DECISION_IDEMPOTENCY_PREFIX = "demo-decision-";

export type DecisionType = (typeof DECISION_TYPES)[number];
export type AiRecommendation = (typeof AI_RECOMMENDATIONS)[number];
export type HumanDecision = (typeof HUMAN_DECISIONS)[number];
export type AiConfidence = (typeof AI_CONFIDENCES)[number];
export type DecisionScenario =
  | "PENDING_OUTCOME"
  | "ALIGNED_CORRECT"
  | "ALIGNED_INCORRECT"
  | "OVERRIDE_CORRECT"
  | "OVERRIDE_INCORRECT"
  | "INCONCLUSIVE";

const sourceReferenceSchema = z.string().trim().min(1).max(2_048);
const decisionReasonSchema = z.string().trim().min(1).max(10_000);

export const createDecisionRecordSchema = z.object({
  idempotencyKey: z.string().trim().regex(/^[A-Za-z0-9_-]{16,128}$/),
  type: z.enum(DECISION_TYPES),
  context: z.string().trim().min(20).max(10_000),
  aiRecommendation: z.object({
    model: z.string().trim().min(1).max(200),
    recommendation: z.enum(AI_RECOMMENDATIONS),
    reasoning: z.string().trim().min(20).max(50_000),
    confidence: z.enum(AI_CONFIDENCES),
    evidenceCited: z.array(sourceReferenceSchema).max(50),
    warningsIssued: z.array(sourceReferenceSchema).max(50),
  }).strict().optional(),
  humanDecision: z.object({
    decision: z.enum(HUMAN_DECISIONS),
    confidence: z.enum(AI_CONFIDENCES),
    statedReason: decisionReasonSchema.optional(),
    outcomePrediction: z.string().trim().min(1).max(10_000).optional(),
  }).strict(),
}).strict().superRefine((candidate, context) => {
  const aiRecommendation = candidate.aiRecommendation;
  const isOverride = aiRecommendation
    ? !isHumanDecisionAligned(aiRecommendation.recommendation, candidate.humanDecision.decision)
    : false;
  if (isOverride && (!candidate.humanDecision.statedReason || candidate.humanDecision.statedReason.length < 50)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["humanDecision", "statedReason"],
      message: "A minimum 50-character reason is required when overriding an AI recommendation.",
    });
  }
});

export const recordDecisionOutcomeSchema = z.object({
  outcomeIdempotencyKey: z.string().trim().regex(/^[A-Za-z0-9_-]{16,128}$/),
  outcomeDescription: z.string().trim().min(50).max(20_000),
  aiWasCorrect: z.boolean().nullable(),
  humanWasCorrect: z.boolean().nullable(),
  whatWeLearned: z.string().trim().min(20).max(20_000),
}).strict();

export const completeDecisionReviewSchema = z.object({
  reviewNotes: z.string().trim().min(20).max(10_000),
}).strict();

export type CreateDecisionRecordInput = z.infer<typeof createDecisionRecordSchema>;
export type RecordDecisionOutcomeInput = z.infer<typeof recordDecisionOutcomeSchema>;
export type CompleteDecisionReviewInput = z.infer<typeof completeDecisionReviewSchema>;

/** Restrict private decision history to its owner unless the caller is privileged. */
export function decisionHistoryVisibilityFilter(caller: { userId: string; role: string }): { humanDecidedById?: string } {
  return caller.role === "admin" || caller.role === "platform_owner"
    ? {}
    : { humanDecidedById: caller.userId };
}

const humanDecisionByAiRecommendation: Record<AiRecommendation, HumanDecision> = {
  APPROVE: "APPROVED",
  REJECT: "REJECTED",
  MODIFY: "MODIFIED",
  DEFER: "DEFERRED",
};

/**
 * Determines whether the final human decision has the same meaning as the AI recommendation.
 * Failure mode: invalid enum values are rejected at the API boundary before reaching this function.
 */
export function isHumanDecisionAligned(
  aiRecommendation: AiRecommendation,
  humanDecision: HumanDecision,
): boolean {
  return humanDecisionByAiRecommendation[aiRecommendation] === humanDecision;
}

/**
 * Classifies a decision only when outcome evidence supports one of the four accountable scenarios.
 * Failure mode: partial or ambiguous outcome evidence returns INCONCLUSIVE instead of inventing a verdict.
 */
export function classifyDecisionScenario(input: {
  alignedWithAi: boolean | null;
  outcomeRecordedAt: Date | null;
  aiWasCorrect: boolean | null;
  humanWasCorrect: boolean | null;
}): DecisionScenario {
  if (!input.outcomeRecordedAt) return "PENDING_OUTCOME";
  if (input.alignedWithAi === null) return "INCONCLUSIVE";

  if (input.alignedWithAi && input.aiWasCorrect === true && input.humanWasCorrect === true) {
    return "ALIGNED_CORRECT";
  }

  if (input.alignedWithAi && input.aiWasCorrect === false && input.humanWasCorrect === false) {
    return "ALIGNED_INCORRECT";
  }

  if (!input.alignedWithAi && input.aiWasCorrect === false && input.humanWasCorrect === true) {
    return "OVERRIDE_CORRECT";
  }

  if (!input.alignedWithAi && input.aiWasCorrect === true && input.humanWasCorrect === false) {
    return "OVERRIDE_INCORRECT";
  }

  return "INCONCLUSIVE";
}

/**
 * Derives review obligations from an observed outcome without changing the underlying outcome facts.
 * Failure mode: an unknown correctness value never creates an accountability trigger.
 */
export function deriveAccountabilityTriggers(input: {
  alignedWithAi: boolean | null;
  aiWasCorrect: boolean | null;
  humanWasCorrect: boolean | null;
}): { aiAccountabilityTriggered: boolean; humanAccountabilityTriggered: boolean } {
  return {
    aiAccountabilityTriggered: input.aiWasCorrect === false,
    humanAccountabilityTriggered:
      input.alignedWithAi === false && input.aiWasCorrect === true && input.humanWasCorrect === false,
  };
}

export const MIN_REPORTED_OUTCOMES_FOR_RATE = 50;

export interface ReportedOutcomeInput {
  reportedConfidence: AiConfidence;
  aiWasReportedCorrect: boolean | null;
}

export interface ReportedAccuracySummary {
  evaluatedReports: number;
  correctReports: number;
  reportedAccuracyPercent: number | null;
  state: "SUFFICIENT_REPORTED_OUTCOMES" | "INSUFFICIENT_REPORTED_OUTCOMES";
}

/**
 * Summarizes caller-reported AI outcome fields by caller-reported confidence band.
 * Failure mode: these self-reports are not independently verified; fewer than the
 * configured minimum produce no percentage.
 */
export function summarizeReportedOutcomeAccuracy(records: ReportedOutcomeInput[]): Record<AiConfidence, ReportedAccuracySummary> {
  const summaries = Object.fromEntries(
    AI_CONFIDENCES.map((confidence) => [
      confidence,
      { evaluatedReports: 0, correctReports: 0, reportedAccuracyPercent: null, state: "INSUFFICIENT_REPORTED_OUTCOMES" as const },
    ]),
  ) as Record<AiConfidence, ReportedAccuracySummary>;

  for (const record of records) {
    if (record.aiWasReportedCorrect === null) continue;
    const summary = summaries[record.reportedConfidence];
    summary.evaluatedReports += 1;
    if (record.aiWasReportedCorrect) summary.correctReports += 1;
  }

  for (const summary of Object.values(summaries)) {
    if (summary.evaluatedReports >= MIN_REPORTED_OUTCOMES_FOR_RATE) {
      summary.reportedAccuracyPercent = Math.round((summary.correctReports / summary.evaluatedReports) * 100);
      summary.state = "SUFFICIENT_REPORTED_OUTCOMES";
    }
  }

  return summaries;
}
