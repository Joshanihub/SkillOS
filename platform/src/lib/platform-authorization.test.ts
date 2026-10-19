import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessOperationalAdmin,
  canManagePlatformOwnership,
  decideOperationalCapabilityAccess,
  hasFounderCapability,
  isOperationalAdminCapability,
  isPlatformOwner,
} from "./platform-authorization";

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

test("role-only admin checks never grant ordinary administrators operational access", () => {
  assert.equal(canAccessOperationalAdmin("platform_owner"), true);
  assert.equal(canAccessOperationalAdmin("admin"), false);
});

test("operational capabilities require a persisted grant for ordinary administrators", () => {
  assert.equal(decideOperationalCapabilityAccess({ currentRole: "admin", ownsPlatform: false, hasGrant: false, accountActive: true }), false);
  assert.equal(decideOperationalCapabilityAccess({ currentRole: "admin", ownsPlatform: false, hasGrant: true, accountActive: true }), true);
  assert.equal(decideOperationalCapabilityAccess({ currentRole: "user", ownsPlatform: false, hasGrant: true, accountActive: true }), false);
  assert.equal(decideOperationalCapabilityAccess({ currentRole: "platform_owner", ownsPlatform: true, hasGrant: false, accountActive: true }), true);
  assert.equal(decideOperationalCapabilityAccess({ currentRole: "platform_owner", ownsPlatform: true, hasGrant: false, accountActive: false }), false);
});

test("capability identifiers are checked against the fixed registry", () => {
  assert.equal(isOperationalAdminCapability("support.manage"), true);
  assert.equal(isOperationalAdminCapability("platform_owner"), false);
  assert.equal(isOperationalAdminCapability("enterprise"), false);
  assert.equal(isOperationalAdminCapability(null), false);
});
