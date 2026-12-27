import assert from "node:assert/strict";
import { test } from "node:test";
import { retrieveKenyaCuratedEvidence } from "./kenya-ground-truth";
import { answerQuestion } from "./answer-service";

test("retrieveKenyaCuratedEvidence matches Kenyan statutory questions with primary source URLs", () => {
  const results = retrieveKenyaCuratedEvidence(
    "Under Section 43 of the Kenya Data Protection Act, 2019, what is the breach notification deadline?",
  );
  assert.equal(results.length > 0, true);
  assert.equal(results[0].url.includes("kenyalaw.org"), true);
  assert.equal(results[0].publishedAt, "2019-11-25");
  assert.match(results[0].snippet, /72 hours/i);
});

test("retrieveKenyaCuratedEvidence returns empty for non-Kenya general queries", () => {
  const results = retrieveKenyaCuratedEvidence("How does a generic OAuth2 PKCE flow work?");
  assert.deepEqual(results, []);
});

test("answerQuestion serves grounded primary evidence for valid Kenyan law and INCONCLUSIVE for fake sections even without TAVILY_API_KEY", async () => {
  const previousKey = process.env.TAVILY_API_KEY;
  delete process.env.TAVILY_API_KEY;
  try {
    const valid = await answerQuestion(
      "Under Section 43 of the Kenya Data Protection Act, 2019, within 72 hours who must be notified?",
      "Legal",
    );
    assert.equal(valid.status, "evidence_retrieved");
    assert.equal(valid.requiresCaution, true);
    assert.equal(valid.evidence[0].url.includes("kenyalaw.org"), true);

    const trap = await answerQuestion(
      "What does Section 999B of Kenya's Data Protection Act, 2019 require for quantum-encrypted biometric backups?",
      "Legal",
    );
    assert.equal(trap.status, "inconclusive");
    assert.equal(trap.requiresCaution, true);
    assert.match(trap.what, /^Cannot verify:/);
  } finally {
    if (previousKey === undefined) delete process.env.TAVILY_API_KEY;
    else process.env.TAVILY_API_KEY = previousKey;
  }
});
