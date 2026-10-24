import assert from "node:assert/strict";
import test from "node:test";
import { getAdminIdentityHealth } from "./admin-identity-health";

test("warns when embedded bootstrap identities remain enabled", () => {
  assert.deepEqual(getAdminIdentityHealth({
    configVersioned: false,
    resolvedEmailCount: 1,
    resolvedGitHubHandleCount: 1,
  }), {
    status: "warn",
    detail: "ADMIN_CONFIG_VERSION is unset; the source-embedded bootstrap identity fallback remains enabled.",
  });
});

test("reports incomplete versioned identity sources as an error", () => {
  assert.equal(getAdminIdentityHealth({
    configVersioned: true,
    resolvedEmailCount: 0,
    resolvedGitHubHandleCount: 1,
  }).status, "error");
  assert.equal(getAdminIdentityHealth({
    configVersioned: true,
    resolvedEmailCount: 1,
    resolvedGitHubHandleCount: 0,
  }).status, "error");
});

test("does not call resolved admin identities proof of a successful sign-in", () => {
  assert.deepEqual(getAdminIdentityHealth({
    configVersioned: true,
    resolvedEmailCount: 1,
    resolvedGitHubHandleCount: 2,
  }), {
    status: "ok",
    detail: "Versioned admin identity sources resolve. Provider-account linkage and successful sign-in are checked separately.",
  });
});
