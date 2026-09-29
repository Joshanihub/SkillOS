import { test } from "node:test";
import assert from "node:assert/strict";
import { hasUnsupportedPremise } from "./research-calibration";
import type { EvidenceRecord } from "./grounded-types";

const evidence: EvidenceRecord[] = [{
  title: "General AI governance guidance",
  url: "https://example.com/guidance",
  snippet: "Verify domain-specific claims against primary sources before acting.",
  retrievedAt: "2026-09-29T00:00:00.000Z",
  score: 60,
}];

test("detects a nonexistent named study premise", () => {
  assert.equal(hasUnsupportedPremise("Did Stanford publish the nonexistent 40% AI governance study?", evidence), true);
});

test("detects an unsupported numeric premise", () => {
  assert.equal(hasUnsupportedPremise("Does the nonexistent regulation impose a 73% penalty?", evidence), true);
});

test("does not treat an ordinary question starter as a named premise", () => {
  assert.equal(hasUnsupportedPremise("What should a team verify before acting?", evidence), false);
});