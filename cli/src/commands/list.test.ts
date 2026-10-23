import assert from "node:assert/strict";
import test from "node:test";
import { normalizeSkillListResponse } from "./list";

test("maps platform skill fields into the CLI display shape", () => {
  assert.deepEqual(
    normalizeSkillListResponse([
      {
        skillName: "agentic-orchestrator",
        displayName: "Agentic Orchestrator",
        tier: 4,
        domain: "Workflow Automation",
        status: "stable",
        content: "not needed by the CLI list view",
      },
    ]),
    [{
      slug: "agentic-orchestrator",
      name: "Agentic Orchestrator",
      tier: 4,
      vertical: "Workflow Automation",
      status: "stable",
    }],
  );
});

test("accepts the CLI's historical field names and wrapped responses", () => {
  assert.deepEqual(
    normalizeSkillListResponse({
      skills: [{ slug: "generalist", name: "Generalist", tier: 0, vertical: "General" }],
    }),
    [{ slug: "generalist", name: "Generalist", tier: 0, vertical: "General" }],
  );
});

test("preserves an empty API catalog as empty", () => {
  assert.deepEqual(normalizeSkillListResponse([]), []);
});

test("rejects malformed records and invalid tier boundaries", () => {
  assert.throws(() => normalizeSkillListResponse({ skills: "not-an-array" }), /unsupported/);
  assert.throws(() => normalizeSkillListResponse([null]), /at index 0 is invalid/);
  assert.throws(
    () => normalizeSkillListResponse([{ skillName: "bad-tier", tier: 5 }]),
    /invalid tier/,
  );
});
