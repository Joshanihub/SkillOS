import assert from "node:assert/strict";
import test from "node:test";
import { parsePublicSkillCatalogResponse } from "./public-skill-catalog";

test("normalizes the live skills API response without exposing extra fields", () => {
  const skills = parsePublicSkillCatalogResponse([
    {
      skillName: "agentic-orchestrator",
      displayName: "Agentic Orchestrator",
      tier: 4,
      domain: "Workflow Automation",
      content: "must not be copied to the UI model",
    },
  ]);

  assert.deepEqual(skills, [
    {
      slug: "agentic-orchestrator",
      name: "Agentic Orchestrator",
      tier: 4,
      vertical: "Workflow Automation",
    },
  ]);
});

test("keeps an empty catalog empty", () => {
  assert.deepEqual(parsePublicSkillCatalogResponse([]), []);
});

test("accepts a valid tier boundary and falls back to a cross-vertical label", () => {
  assert.deepEqual(
    parsePublicSkillCatalogResponse([{ slug: "generalist", name: "Generalist", tier: 0 }]),
    [{ slug: "generalist", name: "Generalist", tier: 0, vertical: "Cross-vertical" }],
  );
});

test("rejects a malformed response instead of presenting a false partial catalog", () => {
  assert.throws(
    () => parsePublicSkillCatalogResponse({ skills: [] }),
    /must be an array/,
  );
  assert.throws(
    () => parsePublicSkillCatalogResponse([{ skillName: "missing-tier" }]),
    /invalid tier/,
  );
  assert.throws(
    () => parsePublicSkillCatalogResponse([null]),
    /entry at index 0 is invalid/,
  );
});
