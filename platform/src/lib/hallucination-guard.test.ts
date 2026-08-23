import assert from "node:assert/strict";
import test from "node:test";
import { guardGroundedAnswer } from "./hallucination-guard";

const evidence = [{ title: "Primary source", url: "https://example.com", snippet: "A cited requirement.", score: 94, retrievedAt: "2026-08-09T00:00:00.000Z" }];

test("keeps a fully cited answer high confidence", () => {
  const result = guardGroundedAnswer({ question: "How does a standard work?", what: "", why: "", when: "", how: "", evidence, claims: [{ content: "A cited requirement.", status: "cited", evidenceIndexes: [0] }], createdAt: "2026-08-09T00:00:00.000Z" });
  assert.equal(result.requiresCaution, false);
  assert.ok(result.confidence >= 90);
});

test("flags unsupported and high-stakes answers", () => {
  const result = guardGroundedAnswer({ question: "What legal action should I take?", industry: "Legal", what: "", why: "", when: "", how: "", evidence, claims: [{ content: "Unsupported claim.", status: "uncited", evidenceIndexes: [] }], createdAt: "2026-08-09T00:00:00.000Z" });
  assert.equal(result.requiresCaution, true);
  assert.ok(result.limitations.some((item) => item.includes("high-stakes")));
});
