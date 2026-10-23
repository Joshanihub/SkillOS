import assert from "node:assert/strict";
import test from "node:test";
import { effectivePaystackAccessPlan } from "./paystack-access";

const now = new Date("2026-10-22T12:00:00.000Z");

function subscription(overrides: Record<string, unknown> = {}) {
  return {
    plan: "pro",
    status: "active",
    paymentProvider: "paystack",
    paymentSubscriptionId: "SUB_abc123",
    currentPeriodEnd: new Date("2026-10-22T11:59:59.000Z"),
    ...overrides,
  };
}

test("keeps a verified recurring plan through its paid period after a failed renewal", () => {
  assert.equal(effectivePaystackAccessPlan(subscription({
    status: "past_due",
    currentPeriodEnd: new Date("2026-10-23T00:00:00.000Z"),
  }), now), "pro");
});

test("expires recurring Paystack access after a failed period without deleting provider identity", () => {
  assert.equal(effectivePaystackAccessPlan(subscription({ status: "past_due" }), now), "free");
});

test("keeps an active recurring plan even when its prior period boundary has arrived", () => {
  assert.equal(effectivePaystackAccessPlan(subscription({ status: "active" }), now), "pro");
});

test("expires an expired one-off Paystack period", () => {
  assert.equal(effectivePaystackAccessPlan(subscription({ paymentSubscriptionId: "txn_123" }), now), "free");
});

test("does not change plans from another provider", () => {
  assert.equal(effectivePaystackAccessPlan(subscription({ paymentProvider: "stripe", status: "past_due" }), now), "pro");
});
