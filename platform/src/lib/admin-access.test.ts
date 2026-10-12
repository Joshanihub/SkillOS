import assert from "node:assert/strict";
import test from "node:test";
import { configuredAdminGitHubHandles, isConfiguredAdminGitHubHandle, normalizeGitHubHandle } from "./admin-access";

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
