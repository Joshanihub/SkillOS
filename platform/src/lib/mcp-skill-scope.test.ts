import assert from "node:assert/strict";
import { test } from "node:test";
import { canActivateMcpSkill, getMcpSkillAllowlist } from "./mcp-skill-scope";

test("OAuth identity scopes are not interpreted as skill-name allowlists", () => {
  assert.equal(
    getMcpSkillAllowlist("oauth", "openid profile email mcp:read mcp:write mcp:admin"),
    null,
  );
  assert.equal(canActivateMcpSkill("oauth", "openid profile email mcp:read mcp:write mcp:admin"), true);
  assert.equal(canActivateMcpSkill("oauth", "openid mcp:write"), false);
});

test("workflow tokens and browser sessions use their own authorization gates", () => {
  assert.equal(getMcpSkillAllowlist("workflow_token", "mcp:workflow"), null);
  assert.equal(getMcpSkillAllowlist("session", "full"), null);
});

test("full and read-only API keys are not skill-name allowlists", () => {
  assert.equal(getMcpSkillAllowlist("api_key", "full"), null);
  assert.equal(getMcpSkillAllowlist("api_key", "read_only"), null);
  assert.equal(canActivateMcpSkill("api_key", "full"), true);
  assert.equal(canActivateMcpSkill("api_key", "read_only"), true);
});

test("API permission scopes are not confused with skill-name allowlists", () => {
  assert.equal(getMcpSkillAllowlist("api_key", "read,write,admin"), null);
  assert.equal(canActivateMcpSkill("api_key", "read,write,admin"), true);
  assert.equal(canActivateMcpSkill("api_key", "write"), false);
});

test("legacy API-key skill allowlists remain restrictive", () => {
  assert.deepEqual(
    getMcpSkillAllowlist("api_key", "software_architect,security_specialist"),
    ["software_architect", "security_specialist"],
  );
  assert.deepEqual(getMcpSkillAllowlist("api_key", ""), [""]);
});
