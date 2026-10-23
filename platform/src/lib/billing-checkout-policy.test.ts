import assert from "node:assert/strict";
import test from "node:test";
import { requiresBillingReconciliationBeforeCheckout } from "./billing-checkout-policy";

test("blocks a second checkout while an active, past-due, or unsettled subscription exists", () => {
  for (const status of ["active", "trialing", "past_due", "paused", "incomplete"]) {
    assert.equal(requiresBillingReconciliationBeforeCheckout({ plan: "pro", status, paymentProvider: "stripe" }), true);
  }
});

test("allows checkout when no paid entitlement or open billing state remains", () => {
  assert.equal(requiresBillingReconciliationBeforeCheckout(null), false);
  assert.equal(requiresBillingReconciliationBeforeCheckout({ plan: "free", status: "active", paymentProvider: "paystack" }), false);
  assert.equal(requiresBillingReconciliationBeforeCheckout({ plan: "pro", status: "cancelled", paymentProvider: "stripe" }), false);
});
