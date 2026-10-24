import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeSkillCatalog } from "./catalog-summary";

test("catalog summary stays empty when the live registry is empty", () => {
  assert.deepEqual(summarizeSkillCatalog([]), {
    skillCount: 0,
    tierCount: 0,
    description: "No published registry definitions are currently available.",
  });
});

test("catalog summary derives counts from the returned skills", () => {
  assert.deepEqual(summarizeSkillCatalog([{ tier: 0 }, { tier: 2 }, { tier: 2 }]), {
    skillCount: 3,
    tierCount: 2,
    description: "Search and filter 3 registry definitions across 2 available tiers.",
  });
});
