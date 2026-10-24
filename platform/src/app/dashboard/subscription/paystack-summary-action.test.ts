import assert from "node:assert/strict";
import test from "node:test";
import { getPaystackSummaryActionState } from "./paystack-summary-action";

test("recurring Paystack subscriptions use provider management", () => {
  assert.equal(getPaystackSummaryActionState({ canManage: true, hasActivePaidSubscription: true }), "manage");
});

test("active non-recurring Paystack subscriptions expose in-app downgrade controls", () => {
  assert.equal(getPaystackSummaryActionState({ canManage: false, hasActivePaidSubscription: true }), "downgrade");
});

test("inactive subscriptions do not expose Paystack actions", () => {
  assert.equal(getPaystackSummaryActionState({ canManage: false, hasActivePaidSubscription: false }), "none");
});

test("provider-managed state takes priority over the active-period downgrade state", () => {
  assert.equal(getPaystackSummaryActionState({ canManage: true, hasActivePaidSubscription: false }), "manage");
});
