import assert from "node:assert/strict";
import test from "node:test";
import { buildAnthropicSkillFile, syncSkillToAnthropic } from "./anthropic-skills";

const source = { id: "skill-id", skillName: "support_helper", displayName: "Support Helper", domain: "customer support", content: "---\nskill_name: support_helper\n---\n\n# Support\n" };

test("Anthropic package conversion creates a compliant top-level SKILL.md", () => {
  const packaged = buildAnthropicSkillFile(source);
  assert.equal(packaged.filename, "support-helper/SKILL.md");
  assert.match(packaged.content, /name: support-helper/);
  assert.match(packaged.content, /description:/);
});

test("Anthropic sync stays disabled unless explicitly enabled", async () => {
  const originalFlag = process.env.ANTHROPIC_SKILLS_SYNC_ENABLED;
  delete process.env.ANTHROPIC_SKILLS_SYNC_ENABLED;
  try {
    const result = await syncSkillToAnthropic(source, async () => { throw new Error("must not call"); });
    assert.equal(result.status, "disabled");
  } finally { if (originalFlag === undefined) delete process.env.ANTHROPIC_SKILLS_SYNC_ENABLED; else process.env.ANTHROPIC_SKILLS_SYNC_ENABLED = originalFlag; }
});

test("Anthropic sync reports missing credentials without making a request", async () => {
  const originalFlag = process.env.ANTHROPIC_SKILLS_SYNC_ENABLED;
  const originalKey = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_SKILLS_SYNC_ENABLED = "true";
  delete process.env.ANTHROPIC_API_KEY;
  try {
    const result = await syncSkillToAnthropic(source, async () => { throw new Error("must not call"); });
    assert.equal(result.status, "unconfigured");
  } finally {
    if (originalFlag === undefined) delete process.env.ANTHROPIC_SKILLS_SYNC_ENABLED; else process.env.ANTHROPIC_SKILLS_SYNC_ENABLED = originalFlag;
    if (originalKey === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = originalKey;
  }
});

test("Anthropic sync records the returned Skill identifier without exposing its key", async () => {
  const originalFlag = process.env.ANTHROPIC_SKILLS_SYNC_ENABLED;
  const originalKey = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_SKILLS_SYNC_ENABLED = "true";
  process.env.ANTHROPIC_API_KEY = "test-key";
  try {
    const result = await syncSkillToAnthropic(source, async (url, init) => {
      assert.equal(url, "https://api.anthropic.com/v1/skills");
      assert.equal(new Headers(init?.headers).get("anthropic-beta"), "skills-2025-10-02");
      assert.ok(init?.body instanceof FormData);
      return new Response(JSON.stringify({ id: "skill_012345" }), { status: 200, headers: { "content-type": "application/json" } });
    });
    assert.deepEqual(result, { status: "synced", reason: "Anthropic custom Skill uploaded.", anthropicSkillId: "skill_012345" });
  } finally {
    if (originalFlag === undefined) delete process.env.ANTHROPIC_SKILLS_SYNC_ENABLED; else process.env.ANTHROPIC_SKILLS_SYNC_ENABLED = originalFlag;
    if (originalKey === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = originalKey;
  }
});

test("Anthropic sync makes an upstream rejection explicit", async () => {
  const originalFlag = process.env.ANTHROPIC_SKILLS_SYNC_ENABLED;
  const originalKey = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_SKILLS_SYNC_ENABLED = "true";
  process.env.ANTHROPIC_API_KEY = "test-key";
  try {
    const result = await syncSkillToAnthropic(source, async () => new Response(JSON.stringify({ error: { message: "package rejected" } }), { status: 422, headers: { "content-type": "application/json" } }));
    assert.deepEqual(result, { status: "failed", reason: "Anthropic Skills API rejected upload (422): package rejected" });
  } finally {
    if (originalFlag === undefined) delete process.env.ANTHROPIC_SKILLS_SYNC_ENABLED; else process.env.ANTHROPIC_SKILLS_SYNC_ENABLED = originalFlag;
    if (originalKey === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = originalKey;
  }
});
