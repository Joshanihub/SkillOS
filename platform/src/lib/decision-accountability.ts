import { z } from "zod";

export const DECISION_TYPES = [
  "SKILL_RETIREMENT",
  "SECURITY_INCIDENT",
  "PARTNER_AGREEMENT",
  "ROADMAP_CHANGE",
  "CONSTITUTIONAL_AMENDMENT",
  "SKILL_PUBLICATION",
  "BOARDROOM_VERDICT",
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
  }).strict(),
  humanDecision: z.object({
    decision: z.enum(HUMAN_DECISIONS),
    confidence: z.enum(AI_CONFIDENCES),
    statedReason: decisionReasonSchema.optional(),
    outcomePrediction: z.string().trim().min(1).max(10_000).optional(),
  }).strict(),
}).strict().superRefine((candidate, context) => {
  const isAligned = isHumanDecisionAligned(candidate.aiRecommendation.recommendation, candidate.humanDecision.decision);
  if (!isAligned && (!candidate.humanDecision.statedReason || candidate.humanDecision.statedReason.length < 50)) {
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
  alignedWithAi: boolean;
  outcomeRecordedAt: Date | null;
  aiWasCorrect: boolean | null;
  humanWasCorrect: boolean | null;
}): DecisionScenario {
  if (!input.outcomeRecordedAt) return "PENDING_OUTCOME";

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
  alignedWithAi: boolean;
  aiWasCorrect: boolean | null;
  humanWasCorrect: boolean | null;
}): { aiAccountabilityTriggered: boolean; humanAccountabilityTriggered: boolean } {
  return {
    aiAccountabilityTriggered: input.aiWasCorrect === false,
    humanAccountabilityTriggered:
      !input.alignedWithAi && input.aiWasCorrect === true && input.humanWasCorrect === false,
  };
}

export interface CalibrationInput {
  aiConfidence: AiConfidence;
  outcomeAiWasCorrect: boolean | null;
}

export interface CalibrationSummary {
  evaluatedOutcomes: number;
  correctOutcomes: number;
  accuracyPercent: number | null;
  state: "CALIBRATED" | "INSUFFICIENT_EVIDENCE";
}

/**
 * Summarizes AI calibration by confidence band using the constitutional minimum of 50 evaluated outcomes.
 * Failure mode: fewer than 50 observed outcomes produce INSUFFICIENT_EVIDENCE and no percentage claim.
 */
export function summarizeCalibration(records: CalibrationInput[]): Record<AiConfidence, CalibrationSummary> {
  const summaries = Object.fromEntries(
    AI_CONFIDENCES.map((confidence) => [
      confidence,
      { evaluatedOutcomes: 0, correctOutcomes: 0, accuracyPercent: null, state: "INSUFFICIENT_EVIDENCE" as const },
    ]),
  ) as Record<AiConfidence, CalibrationSummary>;

  for (const record of records) {
    if (record.outcomeAiWasCorrect === null) continue;
    const summary = summaries[record.aiConfidence];
    summary.evaluatedOutcomes += 1;
    if (record.outcomeAiWasCorrect) summary.correctOutcomes += 1;
  }

  for (const confidence of AI_CONFIDENCES) {
    const summary = summaries[confidence];
    if (summary.evaluatedOutcomes >= 50) {
      summary.accuracyPercent = Math.round((summary.correctOutcomes / summary.evaluatedOutcomes) * 100);
      summary.state = "CALIBRATED";
    }
  }

  return summaries;
}
