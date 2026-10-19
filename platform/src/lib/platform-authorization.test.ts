import assert from "node:assert/strict";
import test from "node:test";
import { canAccessOperationalAdmin, canManagePlatformOwnership, hasFounderCapability, isPlatformOwner } from "./platform-authorization";

test("platform owner is separate from operational administrators", () => {
  assert.equal(isPlatformOwner("platform_owner"), true);
  assert.equal(isPlatformOwner("admin"), false);
  assert.equal(canManagePlatformOwnership("admin"), false);
  assert.equal(canManagePlatformOwnership("user"), false);
  assert.equal(canManagePlatformOwnership("platform_owner"), true);
});

test("enterprise subscription or tenant owner role does not grant platform authorization", () => {
  assert.equal(canAccessOperationalAdmin("user"), false);
  assert.equal(canManagePlatformOwnership("owner"), false);
});

test("founder capability is denied to ordinary admin and user sessions", () => {
  assert.equal(hasFounderCapability(null), false);
  assert.equal(hasFounderCapability({ user: { role: "user" } }), false);
  assert.equal(hasFounderCapability({ user: { role: "admin" } }), false);
  assert.equal(hasFounderCapability({ user: { role: "platform_owner" } }), true);
});

test("platform owner retains operational admin surfaces without entitlement implication", () => {
  assert.equal(canAccessOperationalAdmin("platform_owner"), true);
  assert.equal(canAccessOperationalAdmin("admin"), true);
});
