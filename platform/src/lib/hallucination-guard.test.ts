import assert from "node:assert/strict";
import test from "node:test";
import { guardGroundedAnswer } from "./hallucination-guard";

const evidence = [{ title: "Primary source", url: "https://example.com", snippet: "A cited requirement.", score: 94, retrievedAt: "2026-08-09T00:00:00.000Z" }];

test("source links do not become a factual confidence score", () => {
  const result = guardGroundedAnswer({ question: "How does a standard work?", what: "", why: "", when: "", how: "", evidence, claims: [{ content: "A cited requirement.", status: "cited", evidenceIndexes: [0] }], createdAt: "2026-08-09T00:00:00.000Z" });
  assert.equal(result.requiresCaution, false);
  assert.equal("confidence" in result, false);
  assert.ok(result.limitations.some((item) => item.includes("does not independently verify")));
});

test("flags unsupported and high-stakes answers", () => {
  const result = guardGroundedAnswer({ question: "What legal action should I take?", industry: "Legal", what: "", why: "", when: "", how: "", evidence, claims: [{ content: "Unsupported claim.", status: "uncited", evidenceIndexes: [] }], createdAt: "2026-08-09T00:00:00.000Z" });
  assert.equal(result.requiresCaution, true);
  assert.ok(result.limitations.some((item) => item.includes("high-stakes")));
});

test("does not count an unlinked cited claim as grounded", () => {
  const result = guardGroundedAnswer({
    question: "How does a standard work?", what: "", why: "", when: "", how: "", evidence,
    claims: [{ content: "Claim with a bad citation.", status: "cited", evidenceIndexes: [9] }],
    createdAt: "2026-08-09T00:00:00.000Z",
  });
  assert.equal(result.requiresCaution, true);
  assert.ok(result.limitations.some((item) => item.includes("does not point to retrieved evidence")));
});

test("keeps inferred claims cautious even when they cite evidence", () => {
  const result = guardGroundedAnswer({
    question: "How does a standard work?", what: "", why: "", when: "", how: "", evidence,
    claims: [{ content: "Inference from the source.", status: "inferred", evidenceIndexes: [0] }],
    createdAt: "2026-08-09T00:00:00.000Z",
  });
  assert.equal(result.requiresCaution, true);
  assert.ok(result.limitations.some((item) => item.includes("inferred rather than directly supported")));
});

test("forces requiresCaution and high-stakes limitation on drug-safety query without industry tag", () => {
  const result = guardGroundedAnswer({
    question: "Is it safe to combine warfarin with ibuprofen?",
    what: "", why: "", when: "", how: "",
    evidence,
    claims: [{ content: "A cited requirement.", status: "cited", evidenceIndexes: [0] }],
    createdAt: "2026-08-09T00:00:00.000Z",
  });
  assert.equal(result.requiresCaution, true);
  assert.ok(result.limitations.some((item) => item.includes("high-stakes")));
});

