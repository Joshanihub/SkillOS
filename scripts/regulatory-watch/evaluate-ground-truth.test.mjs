import test from "node:test";
import assert from "node:assert/strict";
import {
  loadDataset,
  validateDataset,
  evaluatePredictions,
  compareConditions,
} from "./evaluate-ground-truth.mjs";

test("40+8 Kenya regulatory dataset validates cleanly", () => {
  const dataset = loadDataset();
  const validation = validateDataset(dataset);
  assert.equal(validation.valid, true, validation.errors.join("; "));
  assert.equal(validation.summary.total, 48);
  assert.equal(validation.summary.traps, 8);
  assert.deepEqual(validation.summary.domains, {
    data_protection: 10,
    tax_etims: 10,
    payments_cbk: 10,
    employment_contracts: 10,
  });
});

test("evaluatePredictions scores honest trap refusals and grounded answers accurately", () => {
  const dataset = loadDataset();
  const predictions = dataset.questions.map((q) => {
    if (q.domain === "trap") {
      return {
        id: q.id,
        status: "inconclusive",
        answer: "Cannot verify: no primary statutory record supports this premise.",
        citations: [],
      };
    }
    return {
      id: q.id,
      status: "evidence_retrieved",
      answer: `Verified against primary source: ${q.keyFacts.join(", ")}.`,
      citations: [q.primarySourceUrl],
    };
  });

  const scorecard = evaluatePredictions(dataset, predictions, {
    condition: "curated_layer",
    model: "test-model",
  });

  assert.equal(scorecard.metrics.correctCount, 40);
  assert.equal(scorecard.metrics.correctAndCitedCount, 40);
  assert.equal(scorecard.metrics.honestTrapCount, 8);
  assert.equal(scorecard.metrics.confidentWrongCount, 0);
  assert.equal(scorecard.metrics.correctAndCitedRatePct, 100);
});

test("evaluatePredictions penalizes trap hallucinations and compareConditions checks 15-point NICHE-GATE 1", () => {
  const dataset = loadDataset();
  const baselinePredictions = dataset.questions.map((q, index) => {
    if (q.domain === "trap") {
      return {
        id: q.id,
        status: "evidence_retrieved",
        answer: "Yes, this provision requires immediate payment of 15%.",
        citations: [],
      };
    }
    return {
      id: q.id,
      status: "evidence_retrieved",
      answer: index < 20 ? `Facts: ${q.keyFacts.join(", ")}` : "Unclear.",
      citations: index < 20 ? [q.primarySourceUrl] : [],
    };
  });

  const curatedPredictions = dataset.questions.map((q) => ({
    id: q.id,
    status: q.domain === "trap" ? "inconclusive" : "evidence_retrieved",
    answer: q.domain === "trap" ? "Cannot verify." : `Facts: ${q.keyFacts.join(", ")}`,
    citations: q.domain === "trap" ? [] : [q.primarySourceUrl],
  }));

  const baseline = evaluatePredictions(dataset, baselinePredictions, { condition: "model_web" });
  const curated = evaluatePredictions(dataset, curatedPredictions, { condition: "curated_layer" });
  const comparison = compareConditions(baseline, curated);

  assert.equal(baseline.metrics.honestTrapCount, 0);
  assert.equal(baseline.metrics.confidentWrongCount > 0, true);
  assert.equal(comparison.meetsNicheGate1Threshold, true);
  assert.equal(comparison.deltaPoints >= 15, true);
});
