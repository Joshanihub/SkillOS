import assert from "node:assert/strict";
import test from "node:test";
import { truncateSkillInfoSection } from "./route";

test("truncates skill detail at a sentence or word boundary", () => {
  const result = truncateSkillInfoSection("First complete sentence. Second sentence has enough detail to exceed the limit.", 32);

  assert.match(result, /\[truncated\]$/);
  assert.doesNotMatch(result, /sentenc\[truncated\]/);
  assert.doesNotMatch(result, /detail\[truncated\]/);
});

test("removes stray section-prefix punctuation", () => {
  assert.equal(truncateSkillInfoSection(": Capability boundaries are explicit.", 100), "Capability boundaries are explicit.");
});