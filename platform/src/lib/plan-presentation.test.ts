import assert from "node:assert/strict";
import test from "node:test";
import { buildPlanPresentation } from "./plan-presentation";

test("founder selection and entitlement stay separate from a free billing subscription", () => {
  const presentation = buildPlanPresentation({
    founderAccess: true,
    effectivePlan: "enterprise",
    accessSource: "founder_selection",
    selection: { selectedPlan: "enterprise", startsAt: new Date("2026-01-01T00:00:00Z"), endsAt: null },
    subscription: { plan: "free", status: "active", paymentProvider: null, currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false },
    overrides: [],
    now: new Date("2026-10-20T00:00:00Z"),
  });

  assert.equal(presentation.founderAccess.active, true);
  assert.equal(presentation.effectiveAccess.plan, "enterprise");
  assert.equal(presentation.founderSelection?.nonExpiring, true);
  assert.equal(presentation.purchasedSubscription.plan, "free");
  assert.equal(presentation.purchasedSubscription.paymentProvider, null);
});

test("ordinary accounts keep purchased plan and do not gain founder access from a matching selection", () => {
  const presentation = buildPlanPresentation({
    founderAccess: false,
    effectivePlan: "pro",
    accessSource: "billing_subscription",
    selection: null,
    subscription: { plan: "pro", status: "active", paymentProvider: "paystack", currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false },
    overrides: [],
  });

  assert.equal(presentation.founderAccess.active, false);
  assert.equal(presentation.effectiveAccess.plan, "pro");
  assert.equal(presentation.founderSelection, null);
});

test("invalid plan values fall back to the canonical free plan", () => {
  const presentation = buildPlanPresentation({
    founderAccess: false,
    effectivePlan: "superuser",
    accessSource: "unknown",
    selection: { selectedPlan: "superuser", startsAt: new Date(), endsAt: null },
    subscription: { plan: "invalid", status: "active", paymentProvider: null, currentPeriodStart: null, currentPeriodEnd: null, cancelAtPeriodEnd: false },
    overrides: [{ plan: "invalid", status: "active", startsAt: new Date(), endsAt: new Date() }],
  });

  assert.equal(presentation.effectiveAccess.plan, "free");
  assert.equal(presentation.purchasedSubscription.plan, "free");
  assert.equal(presentation.founderSelection, null);
  assert.equal(presentation.administrativeOverrides.length, 0);
});
