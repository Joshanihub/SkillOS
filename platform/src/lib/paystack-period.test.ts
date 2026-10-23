import assert from "node:assert/strict";
import test from "node:test";
import { addPaystackBillingInterval } from "./paystack-period";

test("monthly billing clamps a 31st to the final day of the next month", () => {
  assert.equal(
    addPaystackBillingInterval(new Date("2026-01-31T09:45:30.000Z"), "monthly").toISOString(),
    "2026-02-28T09:45:30.000Z",
  );
});

test("monthly billing preserves the day when the next month supports it", () => {
  assert.equal(
    addPaystackBillingInterval(new Date("2026-10-31T09:45:30.000Z"), "monthly").toISOString(),
    "2026-11-30T09:45:30.000Z",
  );
});

test("annual billing clamps leap day in a non-leap destination year", () => {
  assert.equal(
    addPaystackBillingInterval(new Date("2024-02-29T09:45:30.000Z"), "annual").toISOString(),
    "2025-02-28T09:45:30.000Z",
  );
});

test("billing periods preserve the original UTC time across daylight-saving changes", () => {
  assert.equal(
    addPaystackBillingInterval(new Date("2026-03-08T02:30:00.000Z"), "monthly").toISOString(),
    "2026-04-08T02:30:00.000Z",
  );
});
