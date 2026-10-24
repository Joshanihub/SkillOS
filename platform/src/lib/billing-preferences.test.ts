import assert from "node:assert/strict";
import test from "node:test";
import { billingPreferencesPatchSchema } from "./billing-preferences";

test("billing preferences accept only the persisted quota-warning boolean", () => {
  assert.deepEqual(billingPreferencesPatchSchema.parse({ preferences: { quotaWarningEmail: false } }), {
    preferences: { quotaWarningEmail: false },
  });
});

test("billing preferences reject invalid types and unsupported static preference fields", () => {
  assert.equal(billingPreferencesPatchSchema.safeParse({ preferences: { quotaWarningEmail: "false" } }).success, false);
  assert.equal(billingPreferencesPatchSchema.safeParse({ preferences: { quotaWarningEmail: true, marketingEmails: false } }).success, false);
  assert.equal(billingPreferencesPatchSchema.safeParse({ preferences: { quotaWarningEmail: true }, extra: true }).success, false);
});
