import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyDecisionScenario,
  completeDecisionReviewSchema,
  createDecisionRecordSchema,
  DEMO_DECISION_IDEMPOTENCY_PREFIX,
  deriveAccountabilityTriggers,
  isHumanDecisionAligned,
  recordDecisionOutcomeSchema,
  summarizeCalibration,
} from "./decision-accountability";

test("marks the reserved demo decision namespace explicitly", () => {
  assert.equal(DEMO_DECISION_IDEMPOTENCY_PREFIX, "demo-decision-");
  assert.equal(`${DEMO_DECISION_IDEMPOTENCY_PREFIX}clinical-protocol-002`.startsWith(DEMO_DECISION_IDEMPOTENCY_PREFIX), true);
  assert.equal("production-decision-001".startsWith(DEMO_DECISION_IDEMPOTENCY_PREFIX), false);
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

test("keeps partial or ambiguous outcomes inconclusive", () => {
  assert.equal(classifyDecisionScenario({
    alignedWithAi: false,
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

test("does not publish calibration rates below the 50-outcome evidence threshold", () => {
  const records = Array.from({ length: 49 }, () => ({ aiConfidence: "HIGH" as const, outcomeAiWasCorrect: true }));
  const summaries = summarizeCalibration(records);

  assert.deepEqual(summaries.HIGH, {
    evaluatedOutcomes: 49,
    correctOutcomes: 49,
    accuracyPercent: null,
    state: "INSUFFICIENT_EVIDENCE",
  });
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
