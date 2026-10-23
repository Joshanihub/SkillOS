import assert from "node:assert/strict";
import test from "node:test";
import { parseProcessedPaystackRefund, PaystackRefundPayloadError } from "./paystack-refund-event";

test("parses the documented processed refund payload's top-level transaction reference", () => {
  assert.deepEqual(parseProcessedPaystackRefund({
    event: "refund.processed",
    data: {
      status: "processed",
      transaction_reference: "skillos-payment-123",
      refund_reference: "REF_456",
      amount: "1900",
      currency: "usd",
      refunded_at: "2026-10-22T12:00:00.000Z",
    },
  }), {
    refundReference: "REF_456",
    transactionReference: "skillos-payment-123",
    amount: 1900,
    currency: "USD",
    providerProcessedAt: new Date("2026-10-22T12:00:00.000Z"),
  });
});

test("supports a nested transaction reference when a provider payload includes one", () => {
  const parsed = parseProcessedPaystackRefund({
    event: "refund.processed",
    data: {
      status: "processed",
      transaction: { reference: "skillos-payment-123" },
      refund_reference: "REF_456",
      amount: 1900,
      currency: "USD",
    },
  });

  assert.equal(parsed?.transactionReference, "skillos-payment-123");
});

test("ignores non-processed refund events", () => {
  assert.equal(parseProcessedPaystackRefund({
    event: "refund.processing",
    data: { status: "processing" },
  }), null);
});

test("rejects a refund.processed envelope whose payload is not marked processed", () => {
  assert.throws(
    () => parseProcessedPaystackRefund({
      event: "refund.processed",
      data: { status: "processing" },
    }),
    PaystackRefundPayloadError,
  );
});

test("rejects malformed processed refund data instead of acknowledging it as reconciled", () => {
  assert.throws(
    () => parseProcessedPaystackRefund({ event: "refund.processed", data: { status: "processed" } }),
    PaystackRefundPayloadError,
  );
  assert.throws(
    () => parseProcessedPaystackRefund({
      event: "refund.processed",
      data: { status: "processed", transaction_reference: "skillos-payment-123", refund_reference: "REF_456", amount: "0", currency: "USD" },
    }),
    PaystackRefundPayloadError,
  );
});
