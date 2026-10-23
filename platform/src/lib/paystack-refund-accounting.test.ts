import assert from "node:assert/strict";
import test from "node:test";
import { calculateProcessedRefundState } from "./paystack-refund-accounting";

test("keeps an invoice partially refunded until all original minor units are returned", () => {
  assert.deepEqual(calculateProcessedRefundState(10_000, 0, 2_500), {
    status: "partially_refunded",
    totalRefundedMinorUnits: 2_500,
  });
  assert.deepEqual(calculateProcessedRefundState(10_000, 2_500, 7_500), {
    status: "refunded",
    totalRefundedMinorUnits: 10_000,
  });
});

test("rejects excess, negative, and unsafe refund totals", () => {
  assert.throws(() => calculateProcessedRefundState(10_000, 9_000, 1_001), RangeError);
  assert.throws(() => calculateProcessedRefundState(10_000, -1, 1), RangeError);
  assert.throws(() => calculateProcessedRefundState(10_000, 0, Number.MAX_SAFE_INTEGER), RangeError);
});
