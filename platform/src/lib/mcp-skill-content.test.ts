import assert from "node:assert/strict";
import test from "node:test";
import { truncateSkillInfoSection } from "./mcp-skill-content";

test("skill content truncation normalizes leading punctuation and preserves short sections", () => {
  assert.equal(truncateSkillInfoSection("  :  concise content  ", 30), "concise content");
});

test("skill content truncation stops at a useful sentence boundary", () => {
  assert.equal(
    truncateSkillInfoSection("A useful sentence. Extra text follows.", 24),
    "A useful sentence. [truncated]",
  );
});

test("skill content truncation falls back to the last whole word before its bound", () => {
  assert.equal(truncateSkillInfoSection("one two three four", 9), "one two [truncated]");
});
