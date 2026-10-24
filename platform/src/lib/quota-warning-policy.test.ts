import assert from "node:assert/strict";
import test from "node:test";
import { crossesQuotaWarningThreshold, getQuotaWarningThreshold } from "./quota-warning-policy";

test("quota warning threshold rounds up to the first whole activation at or above 80 percent", () => {
  assert.equal(getQuotaWarningThreshold(1), 1);
  assert.equal(getQuotaWarningThreshold(4), 4);
  assert.equal(getQuotaWarningThreshold(5), 4);
  assert.equal(getQuotaWarningThreshold(50), 40);
});

test("unlimited and zero quotas do not produce an email threshold", () => {
  assert.equal(getQuotaWarningThreshold(-1), null);
  assert.equal(getQuotaWarningThreshold(0), 0);
});

test("quota warning email is due only on the successful threshold crossing", () => {
  assert.equal(crossesQuotaWarningThreshold(38, 50), false);
  assert.equal(crossesQuotaWarningThreshold(39, 50), true);
  assert.equal(crossesQuotaWarningThreshold(40, 50), false);
  assert.equal(crossesQuotaWarningThreshold(0, 1), true);
  assert.equal(crossesQuotaWarningThreshold(0, -1), false);
});

test("quota warning policy rejects malformed counts and limits", () => {
  assert.throws(() => getQuotaWarningThreshold(-2), RangeError);
  assert.throws(() => getQuotaWarningThreshold(Number.NaN), RangeError);
  assert.throws(() => crossesQuotaWarningThreshold(-1, 50), RangeError);
});
