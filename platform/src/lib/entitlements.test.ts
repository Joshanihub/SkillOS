import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "./prisma";
import { checkEntitlement, describeEffectiveEntitlements, EntitlementQuotaUnavailableError, loadPlanQuotaMatrix } from "./entitlements";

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

test("persisted founder capability grants every registered access level at every selected plan", async () => {
  for (const plan of ["free", "pro", "team", "enterprise"] as const) {
    const entitlements = describeEffectiveEntitlements(plan, true);
    assert.deepEqual(entitlements.accessLevels, ["ordinary", "premium", "enterprise_only"]);
    assert.equal(entitlements.quotas.ordinary, -1);
    for (const accessLevel of entitlements.accessLevels) {
      const result = await checkEntitlement({ userId: "owner", plan, orgId: null, skillAccessLevel: accessLevel, founderAccess: true });
      assert.deepEqual(result, { allowed: true, remaining: -1 });
    }
  }
});

test("an ordinary admin does not receive founder entitlements", async () => {
  const entitlements = describeEffectiveEntitlements("free", false);
  assert.deepEqual(entitlements.accessLevels, ["ordinary"]);
  const result = await checkEntitlement({ userId: "admin", plan: "free", orgId: null, skillAccessLevel: "enterprise_only", role: "admin" });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "plan_insufficient");
});

test("quota checks fail closed when the configured policy store cannot be read", async () => {
  type LookupDelegate = { findUnique: (...args: unknown[]) => Promise<unknown> };
  const policyDelegate = prisma.rateLimitPolicy as unknown as LookupDelegate;
  const originalLookup = policyDelegate.findUnique;
  policyDelegate.findUnique = async () => {
    throw new Error("policy store unavailable");
  };

  try {
    await assert.rejects(
      () => checkEntitlement({ userId: "quota-owner", plan: "pro", orgId: null, skillAccessLevel: "ordinary" }),
      EntitlementQuotaUnavailableError,
    );
  } finally {
    policyDelegate.findUnique = originalLookup;
  }
});

test("quota displays do not silently substitute code defaults when policy storage is unavailable", async () => {
  type ListDelegate = { findMany: (...args: unknown[]) => Promise<unknown> };
  const policyDelegate = prisma.rateLimitPolicy as unknown as ListDelegate;
  const originalLookup = policyDelegate.findMany;
  policyDelegate.findMany = async () => {
    throw new Error("policy store unavailable");
  };

  try {
    await assert.rejects(() => loadPlanQuotaMatrix(), EntitlementQuotaUnavailableError);
  } finally {
    policyDelegate.findMany = originalLookup;
  }
});
