import assert from "node:assert/strict";
import test from "node:test";
import { isSafeRedirect } from "./auth-redirect-policy";

test("allows an internal relative redirect path", () => {
  assert.equal(isSafeRedirect("/dashboard/settings?tab=security"), true);
});

test("rejects external, protocol-relative, backslash, and empty redirects", () => {
  for (const value of [
    "https://attacker.example/",
    "//attacker.example/",
    "/\\attacker.example/",
    "",
    null,
    undefined,
  ]) {
    assert.equal(isSafeRedirect(value), false, `Unexpectedly accepted ${String(value)}`);
  }
});
