import assert from "node:assert/strict";
import test from "node:test";
import { configuredAdminGitHubHandles, isConfiguredAdminGitHubHandle, isConfiguredAdminUser, normalizeGitHubHandle } from "./admin-access";

test("normalizes valid GitHub handles and rejects malformed inputs", () => {
  assert.equal(normalizeGitHubHandle(" @Joshanihub "), "joshanihub");
  assert.equal(normalizeGitHubHandle("--not-a-handle"), null);
  assert.equal(normalizeGitHubHandle(""), null);
});

test("configured administrator matching is case-insensitive and has no implicit fallback", () => {
  assert.deepEqual([...configuredAdminGitHubHandles("Owner, @Maintainer")], ["owner", "maintainer"]);
  assert.equal(isConfiguredAdminGitHubHandle("OWNER", "owner,maintainer"), true);
  assert.equal(isConfiguredAdminGitHubHandle("owner", undefined), false);
  assert.equal(isConfiguredAdminGitHubHandle("unlisted", "owner"), false);
});

test("admin authorization requires a persisted role and a linked allowlisted provider identity", () => {
  const configuredEmail = "founder@example.com";
  const configuredHandle = "founder-handle";

  assert.equal(isConfiguredAdminUser({
    role: "admin",
    email: configuredEmail,
    accounts: [],
  }, configuredHandle, configuredEmail), false);

  assert.equal(isConfiguredAdminUser({
    role: "user",
    email: configuredEmail,
    accounts: [{ provider: "google", providerAccountId: "google-subject" }],
  }, configuredHandle, configuredEmail), false);

  assert.equal(isConfiguredAdminUser({
    role: "admin",
    email: configuredEmail,
    accounts: [{ provider: "google", providerAccountId: "google-subject" }],
  }, configuredHandle, configuredEmail), true);

  assert.equal(isConfiguredAdminUser({
    role: "admin",
    githubHandle: configuredHandle,
    githubId: "expected-subject",
    accounts: [{ provider: "github", providerAccountId: "different-subject" }],
  }, configuredHandle, configuredEmail), false);

  assert.equal(isConfiguredAdminUser({
    role: "admin",
    githubHandle: configuredHandle,
    githubId: "expected-subject",
    accounts: [{ provider: "github", providerAccountId: "expected-subject" }],
  }, configuredHandle, configuredEmail), true);
});
