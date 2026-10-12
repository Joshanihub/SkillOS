import assert from "node:assert/strict";
import test from "node:test";
import { buildProjectIntelligenceSnapshot } from "./project-intelligence";

test("generates a PID from actual stored inputs without manufacturing an outcome", () => {
  const snapshot = buildProjectIntelligenceSnapshot({
    generatedAt: new Date("2026-09-08T12:00:00.000Z"),
    memories: [{
      id: "memory-1",
      title: "Recorded standard",
      category: "standard",
      content: "Use a verified source before making a product claim.",
      timestamp: new Date("2026-09-08T10:00:00.000Z"),
    }],
    decisions: [{
      id: "decision-1",
      type: "ROADMAP_CHANGE",
      context: "The roadmap was deferred pending real implementation evidence.",
      aiRecommendation: "DEFER",
      aiConfidence: "HIGH",
      humanDecision: "DEFERRED",
      alignedWithAi: true,
      outcomeRecordedAt: null,
      outcomeAiWasCorrect: null,
      outcomeHumanWasCorrect: null,
      createdAt: new Date("2026-09-08T11:00:00.000Z"),
    }],
  });

  assert.match(snapshot.content, /Recorded standard/);
  assert.match(snapshot.content, /PENDING_OUTCOME/);
  assert.match(snapshot.content, /PROVIDER_NOT_CONFIGURED/);
  assert.equal(snapshot.sources.length, 2);
});

test("marks an outcome with missing correctness as inconclusive", () => {
  const snapshot = buildProjectIntelligenceSnapshot({
    generatedAt: new Date(),
    memories: [],
    decisions: [{
      id: "decision-2",
      type: "SECURITY_INCIDENT",
      context: "An incident outcome was recorded but no correctness conclusion was available.",
      aiRecommendation: "REJECT",
      aiConfidence: "LOW",
      humanDecision: "REJECTED",
      alignedWithAi: true,
      outcomeRecordedAt: new Date(),
      outcomeAiWasCorrect: null,
      outcomeHumanWasCorrect: null,
      createdAt: new Date(),
    }],
  });

  assert.match(snapshot.content, /INCONCLUSIVE/);
});
