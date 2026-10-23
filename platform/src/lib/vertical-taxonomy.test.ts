import assert from "node:assert/strict";
import test from "node:test";
import { matchesSkillVertical, VERTICAL_SKILL_KEYWORDS } from "./vertical-taxonomy";

function registryEntry(overrides: Partial<Parameters<typeof matchesSkillVertical>[0]> = {}) {
  return {
    domain: "",
    skillName: "",
    vertical: null,
    tags: [],
    ...overrides,
  };
}

test("every browse category has a non-empty matching taxonomy", () => {
  assert.ok(Object.keys(VERTICAL_SKILL_KEYWORDS).length >= 10);
  for (const [slug, keywords] of Object.entries(VERTICAL_SKILL_KEYWORDS)) {
    assert.ok(keywords.length > 0, `${slug} needs at least one registry-domain match`);
    assert.equal(matchesSkillVertical(registryEntry({ domain: keywords[0] }), slug), true);
  }
});

test("matching uses vertical tags, skill names, and case-insensitive normalized domains", () => {
  assert.equal(matchesSkillVertical(registryEntry({ vertical: "healthcare,clinical" }), "healthcare"), true);
  assert.equal(matchesSkillVertical(registryEntry({ skillName: "healthcare_specialist" }), "healthcare"), true);
  assert.equal(matchesSkillVertical(registryEntry({ domain: "FINANCIAL TECHNOLOGY & COMPLIANCE" }), "fintech"), true);
  assert.equal(matchesSkillVertical(registryEntry({ tags: ["real-estate"] }), "real-estate"), true);
});

test("unknown categories do not match registry entries", () => {
  assert.equal(matchesSkillVertical(registryEntry({ domain: "Software Engineering" }), "unknown"), false);
});
