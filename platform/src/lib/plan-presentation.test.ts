import assert from "node:assert/strict";
import test from "node:test";
import { buildPlanPresentation } from "./plan-presentation";

test("founder/operator receives complete diagnostic plan presentation", () => {
  const presentation = buildPlanPresentation({
    founderAccess: true,
    effectivePlan: "enterprise",
    accessSource: "founder_selection",
    selection: { selectedPlan: "enterprise", startsAt: new Date("2026-01-01T00:00:00Z"), endsAt: null },
    subscription: { plan: "free", status: "active", paymentProvider: null, currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false },
    overrides: [],
    isOperator: true,
    now: new Date("2026-10-20T00:00:00Z"),
  });

  assert.equal(presentation.isOperator, true);
  if (!presentation.isOperator) throw new Error("Expected operator presentation");
  assert.equal(presentation.founderAccess.active, true);
  assert.equal(presentation.effectiveAccess.plan, "enterprise");
  assert.equal(presentation.founderSelection?.nonExpiring, true);
  assert.equal(presentation.purchasedSubscription.plan, "free");
  assert.equal(presentation.purchasedSubscription.paymentProvider, null);
});

test("ordinary non-operator account receives only user plan summary and drops all operator fields", () => {
  const presentation = buildPlanPresentation({
    founderAccess: false,
    effectivePlan: "pro",
    accessSource: "billing_subscription",
    selection: { selectedPlan: "enterprise", startsAt: new Date(), endsAt: null },
    subscription: {
      plan: "pro",
      status: "active",
      paymentProvider: "paystack",
      currentPeriodStart: null,
      currentPeriodEnd: new Date("2026-12-01T00:00:00.000Z"),
      cancelAtPeriodEnd: false,
    },
    overrides: [{ plan: "enterprise", status: "active", startsAt: new Date(), endsAt: new Date() }],
    isOperator: false,
  });

  assert.equal(presentation.isOperator, false);
  assert.equal(presentation.plan, "pro");
  assert.equal(presentation.status, "active");
  assert.equal(presentation.currentPeriodEnd, "2026-12-01T00:00:00.000Z");
  assert.equal(presentation.cancelAtPeriodEnd, false);

  // Security barrier: operator-only diagnostic fields MUST NOT exist on the payload
  assert.equal("founderAccess" in presentation, false);
  assert.equal("effectiveAccess" in presentation, false);
  assert.equal("founderSelection" in presentation, false);
  assert.equal("purchasedSubscription" in presentation, false);
  assert.equal("administrativeOverrides" in presentation, false);
  assert.deepEqual(Object.keys(presentation).sort(), [
    "cancelAtPeriodEnd",
    "currentPeriodEnd",
    "isOperator",
    "plan",
    "status",
  ]);
});

test("invalid plan values fall back to canonical free plan for non-operators", () => {
  const presentation = buildPlanPresentation({
    founderAccess: false,
    effectivePlan: "superuser",
    accessSource: "unknown",
    selection: null,
    subscription: { plan: "invalid", status: "active", paymentProvider: null, currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false },
    overrides: [],
    isOperator: false,
  });

  assert.equal(presentation.isOperator, false);
  assert.equal(presentation.plan, "free");
  assert.equal("founderAccess" in presentation, false);
});

test("invalid plan values fall back to canonical free plan for operators", () => {
  const presentation = buildPlanPresentation({
    founderAccess: false,
    effectivePlan: "superuser",
    accessSource: "unknown",
    selection: { selectedPlan: "superuser", startsAt: new Date(), endsAt: null },
    subscription: { plan: "invalid", status: "active", paymentProvider: null, currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false },
    overrides: [{ plan: "invalid", status: "active", startsAt: new Date(), endsAt: new Date() }],
    isOperator: true,
  });

  assert.equal(presentation.isOperator, true);
  if (!presentation.isOperator) throw new Error("Expected operator presentation");
  assert.equal(presentation.effectiveAccess.plan, "free");
  assert.equal(presentation.purchasedSubscription.plan, "free");
  assert.equal(presentation.founderSelection, null);
  assert.equal(presentation.administrativeOverrides.length, 0);
});
