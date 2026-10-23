import assert from "node:assert/strict";
import test from "node:test";
import {
  PaystackPaymentVerificationError,
  validatePaystackRecurringTransaction,
} from "./paystack-billing";
import { isTrustedPaystackManagementUrl, type PaystackVerifiedTransaction } from "./paystack";

const expected = {
  reference: "txn_renewal_01",
  subscriptionCode: "SUB_ab12CD34",
  customerCode: "CUS_owner123",
  amount: 2_900,
  currency: "KES",
};

function verifiedTransaction(overrides: Partial<PaystackVerifiedTransaction> = {}): PaystackVerifiedTransaction {
  return {
    id: "provider-transaction-1",
    reference: expected.reference,
    status: "success",
    amount: expected.amount,
    currency: expected.currency,
    customerCode: expected.customerCode,
    subscriptionCode: expected.subscriptionCode,
    paidAt: new Date("2026-10-22T10:00:00.000Z"),
    metadata: {},
    ...overrides,
  };
}

test("accepts a verified recurring transaction that matches its local owner and plan", () => {
  assert.doesNotThrow(() => validatePaystackRecurringTransaction(verifiedTransaction(), expected));
});

test("rejects an unsettled provider transaction", () => {
  assert.throws(
    () => validatePaystackRecurringTransaction(verifiedTransaction({ status: "pending" }), expected),
    (error: unknown) => error instanceof PaystackPaymentVerificationError && error.code === "PAYMENT_PENDING",
  );
});

test("rejects a different transaction reference or subscription", () => {
  assert.throws(
    () => validatePaystackRecurringTransaction(verifiedTransaction({ reference: "other-reference" }), expected),
    (error: unknown) => error instanceof PaystackPaymentVerificationError && error.code === "SUBSCRIPTION_MISMATCH",
  );
  assert.throws(
    () => validatePaystackRecurringTransaction(verifiedTransaction({ subscriptionCode: "SUB_other" }), expected),
    (error: unknown) => error instanceof PaystackPaymentVerificationError && error.code === "SUBSCRIPTION_MISMATCH",
  );
});

test("rejects a different customer, amount, or currency", () => {
  assert.throws(
    () => validatePaystackRecurringTransaction(verifiedTransaction({ customerCode: "CUS_other" }), expected),
    (error: unknown) => error instanceof PaystackPaymentVerificationError && error.code === "CUSTOMER_MISMATCH",
  );
  assert.throws(
    () => validatePaystackRecurringTransaction(verifiedTransaction({ amount: expected.amount + 1 }), expected),
    (error: unknown) => error instanceof PaystackPaymentVerificationError && error.code === "AMOUNT_OR_CURRENCY_MISMATCH",
  );
  assert.throws(
    () => validatePaystackRecurringTransaction(verifiedTransaction({ currency: "USD" }), expected),
    (error: unknown) => error instanceof PaystackPaymentVerificationError && error.code === "AMOUNT_OR_CURRENCY_MISMATCH",
  );
});

test("accepts only HTTPS Paystack management links without credentials or custom ports", () => {
  assert.equal(isTrustedPaystackManagementUrl("https://paystack.com/manage/subscriptions/example?token=abc"), true);
  assert.equal(isTrustedPaystackManagementUrl("https://dashboard.paystack.com/manage/example"), true);
  assert.equal(isTrustedPaystackManagementUrl("http://paystack.com/manage/example"), false);
  assert.equal(isTrustedPaystackManagementUrl("https://paystack.com.attacker.example/manage"), false);
  assert.equal(isTrustedPaystackManagementUrl("https://user@paystack.com/manage"), false);
  assert.equal(isTrustedPaystackManagementUrl("https://paystack.com:8443/manage"), false);
});
