import assert from "node:assert/strict";
import test from "node:test";
import { normalizeGitHubRepositoryFullName, parseGitHubWorkflowEvent } from "./github-workflow-event";

test("repository binding is canonical and rejects malformed paths", () => {
  assert.equal(normalizeGitHubRepositoryFullName("Joshanihub/SkillOS"), "joshanihub/skillos");
  assert.equal(normalizeGitHubRepositoryFullName("owner/repo/extra"), null);
  assert.equal(normalizeGitHubRepositoryFullName("https://github.com/owner/repo"), null);
  assert.equal(normalizeGitHubRepositoryFullName("../repo"), null);
});

test("only opened issue and pull request events become minimized workflow inputs", () => {
  const parsed = parseGitHubWorkflowEvent("issues", {
    action: "opened",
    repository: { full_name: "owner/repo", private: true, clone_url: "https://example.invalid/secret" },
    issue: {
      number: 7,
      title: "Needs review",
      body: "User supplied issue text",
      html_url: "https://github.com/owner/repo/issues/7",
      labels: [{ name: "bug" }],
    },
    sender: { login: "builder" },
    installation: { id: 1234 },
    credentials: "must not pass through",
  });

  assert.deepEqual(parsed, {
    eventType: "issues",
    repository: "owner/repo",
    input: {
      eventType: "issues",
      action: "opened",
      repository: "owner/repo",
      number: 7,
      title: "Needs review",
      body: "User supplied issue text",
      url: "https://github.com/owner/repo/issues/7",
      sender: "builder",
      labels: ["bug"],
    },
  });
  assert.equal(JSON.stringify(parsed).includes("installation"), false);
  assert.equal(JSON.stringify(parsed).includes("credentials"), false);
});

test("non-opened, unsupported, and malformed webhook events are ignored", () => {
  const base = { repository: { full_name: "owner/repo" }, issue: { number: 1, title: "x" }, action: "edited" };
  assert.equal(parseGitHubWorkflowEvent("issues", base), null);
  assert.equal(parseGitHubWorkflowEvent("issue_comment", base), null);
  assert.equal(parseGitHubWorkflowEvent("pull_request", { ...base, action: "opened" }), null);
});
