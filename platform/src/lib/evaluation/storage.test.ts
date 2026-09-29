import assert from "node:assert/strict";
import test from "node:test";
import { createEvaluationEvidenceReceipt, sha256Evidence } from "./storage";
import type { EvaluationRun } from "./types";

const rawEvaluationRun: EvaluationRun = {
  id: "eval_run_receipt_test",
  skillId: "security-audit",
  skillVersion: "1.0.0",
  status: "complete",
  finalVerdict: "pass",
  passToTheK: 1,
  passAtK: 1,
  kValue: 3,
  totalCases: 1,
  casesPassingAllK: 1,
  casesPassingAtLeastOne: 1,
  startedAt: "2026-09-29T00:00:00.000Z",
  completedAt: "2026-09-29T00:00:01.000Z",
  trials: [{
    id: "trial_receipt_test",
    caseId: "case_receipt_test",
    skillVersion: "1.0.0",
    model: "test-model",
    configuration: { temperature: 0.2, secretOption: "must-not-persist" },
    toolCalls: [{ arguments: "must-not-persist" }],
    output: "Private model output must not persist in the evidence receipt.",
    error: "Private provider error must not persist in the evidence receipt.",
    durationMs: 100,
    tokensUsed: 20,
    timestamp: "2026-09-29T00:00:01.000Z",
  }],
  verdicts: [{
    trialId: "trial_receipt_test",
    caseId: "case_receipt_test",
    verdict: "pass",
    score: 100,
    rationale: "Private grader rationale must not persist in the evidence receipt.",
    graderType: "code",
    evaluatedAt: "2026-09-29T00:00:01.000Z",
  }],
};

test("evaluation evidence receipt retains commitments without raw evaluation content", () => {
  const receipt = createEvaluationEvidenceReceipt(rawEvaluationRun);
  const serializedReceipt = JSON.stringify(receipt);

  assert.equal(serializedReceipt.includes("Private model output"), false);
  assert.equal(serializedReceipt.includes("Private provider error"), false);
  assert.equal(serializedReceipt.includes("Private grader rationale"), false);
  assert.equal(serializedReceipt.includes("must-not-persist"), false);
  assert.match(receipt.trials[0].outputSha256, /^[a-f0-9]{64}$/);
  assert.match(receipt.verdicts[0].rationaleSha256, /^[a-f0-9]{64}$/);
});

test("evaluation evidence hashes are stable when object key order differs", () => {
  assert.equal(
    sha256Evidence({ beta: [2, 3], alpha: { y: true, x: "value" } }),
    sha256Evidence({ alpha: { x: "value", y: true }, beta: [2, 3] }),
  );
});
