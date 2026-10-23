import assert from "node:assert/strict";
import test from "node:test";

import { fetchCloudProjectRules, formatProjectRulesSection, MAX_PROJECT_RULES_BYTES, ProjectRulesUnavailableError } from "../project-rules.js";

test("fetches and labels saved account rules using the caller's API key", async () => {
  let requestedUrl = "";
  let authorization = "";
  const result = await fetchCloudProjectRules("sk-os-secret", "https://platform.example/", async (input, init) => {
    requestedUrl = String(input);
    authorization = new Headers(init?.headers).get("authorization") ?? "";
    return new Response(JSON.stringify({ rules: { content: "privacy: strict", timestamp: "2026-10-22T12:00:00.000Z", isDefault: false } }), { status: 200 });
  });

  assert.equal(requestedUrl, "https://platform.example/api/rules");
  assert.equal(authorization, "Bearer sk-os-secret");
  assert.deepEqual(result, {
    content: "privacy: strict",
    updatedAt: "2026-10-22T12:00:00.000Z",
    source: "account",
  });
});

test("skips the unsaved dashboard default and does not call without cloud configuration", async () => {
  let requestCount = 0;
  const defaultRules = await fetchCloudProjectRules("sk-os-key", "https://platform.example", async () => {
    requestCount++;
    return new Response(JSON.stringify({ rules: { content: "preview only", timestamp: null, isDefault: true } }), { status: 200 });
  });
  const offlineRules = await fetchCloudProjectRules(undefined, undefined, async () => {
    requestCount++;
    throw new Error("must not run");
  });

  assert.equal(defaultRules, null);
  assert.equal(offlineRules, null);
  assert.equal(requestCount, 1);
});

test("fails closed on unauthorized, unavailable, malformed, or oversized cloud rules", async () => {
  await assert.rejects(
    fetchCloudProjectRules("sk-os-key", "https://platform.example", async () => new Response("{}", { status: 401 })),
    (error: unknown) => error instanceof ProjectRulesUnavailableError && /reauthorize/i.test(error.message),
  );
  await assert.rejects(
    fetchCloudProjectRules("sk-os-key", "https://platform.example", async () => { throw new Error("network details"); }),
    (error: unknown) => error instanceof ProjectRulesUnavailableError && !error.message.includes("network details"),
  );
  await assert.rejects(
    fetchCloudProjectRules("sk-os-key", "https://platform.example", async () => new Response("not-json", { status: 200 })),
    ProjectRulesUnavailableError,
  );
  await assert.rejects(
    fetchCloudProjectRules("sk-os-key", "https://platform.example", async () => new Response(JSON.stringify({ rules: { content: "x".repeat(MAX_PROJECT_RULES_BYTES + 1), timestamp: null, isDefault: false } }), { status: 200 })),
    ProjectRulesUnavailableError,
  );
});

test("formats cloud and local rules as bounded user content without breaking code fences", () => {
  const section = formatProjectRulesSection([
    { content: "rules with ``` fences", updatedAt: null, source: "account" },
    { content: "local constraint", updatedAt: null, source: "workspace" },
  ]);

  assert.match(section, /Saved SkillOS account rules/);
  assert.match(section, /Local workspace rules/);
  assert.match(section, /user-provided project constraints/i);
  assert.match(section, /````yaml[\s\S]*rules with ``` fences[\s\S]*````/);
  assert.match(section, /do not override system safety/i);
});
