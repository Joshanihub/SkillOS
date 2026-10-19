import assert from "node:assert/strict";
import test from "node:test";
import { checkEntitlement } from "./entitlements";

test("administrator role does not grant a free subscription access to premium skills", async () => {
  const result = await checkEntitlement({
    userId: "founder-user",
    plan: "free",
    orgId: null,
    skillAccessLevel: "premium",
    role: "admin",
  });

  assert.equal(result.allowed, false);
  assert.equal(result.reason, "plan_insufficient");
});

test("administrator role does not grant enterprise-only skills on a free plan", async () => {
  const result = await checkEntitlement({
    userId: "founder-user",
    plan: "free",
    orgId: null,
    skillAccessLevel: "enterprise_only",
    role: "admin",
  });

  assert.equal(result.allowed, false);
  assert.equal(result.reason, "plan_insufficient");
});

test("an enterprise subscription grants enterprise access independently of role", async () => {
  const result = await checkEntitlement({
    userId: "paid-user",
    plan: "enterprise",
    orgId: null,
    skillAccessLevel: "enterprise_only",
    role: "user",
  });

  assert.deepEqual(result, { allowed: true, remaining: -1 });
});
