import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyDecisionScenario,
  completeDecisionReviewSchema,
  createDecisionRecordSchema,
  decisionHistoryVisibilityFilter,
  DEMO_DECISION_IDEMPOTENCY_PREFIX,
  deriveAccountabilityTriggers,
  isHumanDecisionAligned,
  recordDecisionOutcomeSchema,
  MIN_REPORTED_OUTCOMES_FOR_RATE,
  summarizeReportedOutcomeAccuracy,
} from "./decision-accountability";

test("marks the reserved demo decision namespace explicitly", () => {
  assert.equal(DEMO_DECISION_IDEMPOTENCY_PREFIX, "demo-decision-");
  assert.equal(`${DEMO_DECISION_IDEMPOTENCY_PREFIX}clinical-protocol-002`.startsWith(DEMO_DECISION_IDEMPOTENCY_PREFIX), true);
  assert.equal("production-decision-001".startsWith(DEMO_DECISION_IDEMPOTENCY_PREFIX), false);
});

test("decision history is owner-scoped unless the caller is an administrator", () => {
  assert.deepEqual(decisionHistoryVisibilityFilter({ userId: "user-a", role: "user" }), { humanDecidedById: "user-a" });
  assert.deepEqual(decisionHistoryVisibilityFilter({ userId: "admin-a", role: "admin" }), {});
  assert.deepEqual(decisionHistoryVisibilityFilter({ userId: "owner-a", role: "platform_owner" }), {});
});

test("maps semantic AI and human decisions before determining alignment", () => {
  assert.equal(isHumanDecisionAligned("APPROVE", "APPROVED"), true);
  assert.equal(isHumanDecisionAligned("MODIFY", "REJECTED"), false);
});

test("requires a substantive reason for a human override", () => {
  const parsed = createDecisionRecordSchema.safeParse({
    idempotencyKey: "decision-create-key-0001",
    type: "ROADMAP_CHANGE",
    context: "Changing the execution schedule after reviewing current operating evidence.",
    aiRecommendation: {
      model: "governance-model",
      recommendation: "REJECT",
      reasoning: "The available evidence does not support changing the schedule at this time.",
      confidence: "HIGH",
      evidenceCited: ["docs/current-evidence.md"],
      warningsIssued: [],
    },
    humanDecision: {
      decision: "APPROVED",
      confidence: "MEDIUM",
      statedReason: "I disagree",
    },
  });

  assert.equal(parsed.success, false);
});

test("accepts a human-only decision without inventing an AI recommendation", () => {
  const parsed = createDecisionRecordSchema.safeParse({
    idempotencyKey: "decision-human-key-0001",
    type: "EVIDENCE_REVIEW",
    context: "A reviewer assessed the retrieved source excerpts and recorded a separate human decision.",
    humanDecision: {
      decision: "DEFERRED",
      confidence: "MEDIUM",
      statedReason: "The source excerpts need to be checked against primary guidance before action.",
    },
  });

  assert.equal(parsed.success, true);
  if (parsed.success) assert.equal(parsed.data.aiRecommendation, undefined);
});

test("keeps partial or ambiguous outcomes inconclusive", () => {
  assert.equal(classifyDecisionScenario({
    alignedWithAi: false,
    outcomeRecordedAt: new Date(),
    aiWasCorrect: null,
    humanWasCorrect: true,
  }), "INCONCLUSIVE");
});

test("does not compare a human-only decision against a missing AI recommendation", () => {
  assert.equal(classifyDecisionScenario({
    alignedWithAi: null,
    outcomeRecordedAt: new Date(),
    aiWasCorrect: null,
    humanWasCorrect: true,
  }), "INCONCLUSIVE");
});

test("flags the appropriate review obligation for a harmful override", () => {
  assert.deepEqual(deriveAccountabilityTriggers({
    alignedWithAi: false,
    aiWasCorrect: true,
    humanWasCorrect: false,
  }), {
    aiAccountabilityTriggered: false,
    humanAccountabilityTriggered: true,
  });
});

test("does not publish user-reported correctness rates below the minimum count", () => {
  const records = Array.from({ length: MIN_REPORTED_OUTCOMES_FOR_RATE - 1 }, () => ({ reportedConfidence: "HIGH" as const, aiWasReportedCorrect: true }));
  const summaries = summarizeReportedOutcomeAccuracy(records);

  assert.deepEqual(summaries.HIGH, {
    evaluatedReports: MIN_REPORTED_OUTCOMES_FOR_RATE - 1,
    correctReports: MIN_REPORTED_OUTCOMES_FOR_RATE - 1,
    reportedAccuracyPercent: null,
    state: "INSUFFICIENT_REPORTED_OUTCOMES",
  });
});

test("shows a reported rate only after the configured outcome count", () => {
  const records = Array.from({ length: MIN_REPORTED_OUTCOMES_FOR_RATE }, () => ({ reportedConfidence: "HIGH" as const, aiWasReportedCorrect: true }));
  const summaries = summarizeReportedOutcomeAccuracy(records);
  assert.equal(summaries.HIGH.state, "SUFFICIENT_REPORTED_OUTCOMES");
  assert.equal(summaries.HIGH.reportedAccuracyPercent, 100);
});

test("requires a substantive immutable-review note", () => {
  assert.equal(completeDecisionReviewSchema.safeParse({ reviewNotes: "too short" }).success, false);
  assert.equal(completeDecisionReviewSchema.safeParse({
    reviewNotes: "The recommendation and observed outcome were reviewed against the recorded evidence.",
  }).success, true);
});

test("keeps an outcome distinct from its later review", () => {
  const parsed = recordDecisionOutcomeSchema.safeParse({
    outcomeIdempotencyKey: "decision-outcome-key-0001",
    outcomeDescription: "The operational outcome was observed directly after the selected intervention completed.",
    aiWasCorrect: true,
    humanWasCorrect: false,
    whatWeLearned: "The recorded warning should be treated as a required review signal in comparable cases.",
    reviewed: true,
  });

  assert.equal(parsed.success, false);
});
