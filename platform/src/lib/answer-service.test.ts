import { test } from "node:test";
import assert from "node:assert/strict";
import { hasPremiseNotFoundInResults } from "./research-premise-presence";
import { buildGroundedAnswer } from "./answer-service";
import type { EvidenceRecord } from "./grounded-types";

const evidence: EvidenceRecord[] = [{
  title: "General AI governance guidance",
  url: "https://example.com/guidance",
  snippet: "Verify domain-specific claims against primary sources before acting.",
  retrievedAt: "2026-09-29T00:00:00.000Z",
  score: 60,
}];

const kenyaDpaEvidence: EvidenceRecord[] = [{
  title: "Kenya Data Protection Act, 2019",
  url: "https://new.kenyalaw.org/akn/ke/act/2019/24/eng@2022-12-31",
  snippet: "Under Section 43 of the Data Protection Act, 2019, a data controller must notify the Data Commissioner within 72 hours of becoming aware of a personal data breach.",
  publishedAt: "2019-11-25",
  retrievedAt: "2026-12-26T00:00:00.000Z",
  score: 92,
}];

test("detects a nonexistent named study premise", () => {
  assert.equal(hasPremiseNotFoundInResults("Did Stanford publish the nonexistent 40% AI governance study?", evidence), true);
});

test("detects an unsupported numeric premise", () => {
  assert.equal(hasPremiseNotFoundInResults("Does the nonexistent regulation impose a 73% penalty?", evidence), true);
});

test("does not treat an ordinary question starter as a named premise", () => {
  assert.equal(hasPremiseNotFoundInResults("What should a team verify before acting?", evidence), false);
});

test("detects fake statutory citations and alphanumeric sections even when real Act snippets exist", () => {
  assert.equal(
    hasPremiseNotFoundInResults("What does Section 999B of Kenya's Data Protection Act, 2019 require?", kenyaDpaEvidence),
    true,
  );
  assert.equal(
    hasPremiseNotFoundInResults("Under ODPC Regulation 88(4), why must sole proprietors pay KES 5,000,000?", kenyaDpaEvidence),
    true,
  );
});

test("accepts grounded statutory citations present in retrieved evidence", () => {
  assert.equal(
    hasPremiseNotFoundInResults("Under Section 43 of the Data Protection Act, 2019, within how many hours must a breach be reported (72)?", kenyaDpaEvidence),
    false,
  );
});

test("buildGroundedAnswer returns inconclusive with explicit refusal when premise is missing or evidence is empty", () => {
  const fakeLawResult = buildGroundedAnswer(
    "What does Section 999B of Kenya's Data Protection Act, 2019 require?",
    "Legal",
    kenyaDpaEvidence,
    "2026-12-26T00:00:00.000Z",
  );
  assert.equal(fakeLawResult.status, "inconclusive");
  assert.equal(fakeLawResult.requiresCaution, true);
  assert.match(fakeLawResult.what, /^Cannot verify:/);

  const emptyResult = buildGroundedAnswer(
    "What unpublished draft penalties is CBK considering?",
    "Finance",
    [],
    "2026-12-26T00:00:00.000Z",
  );
  assert.equal(emptyResult.status, "inconclusive");
  assert.equal(emptyResult.requiresCaution, true);
  assert.equal(emptyResult.evidence.length, 0);
  assert.match(emptyResult.what, /^Cannot verify:/);
});
