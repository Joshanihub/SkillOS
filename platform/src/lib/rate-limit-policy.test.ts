import assert from "node:assert/strict";
import test from "node:test";
import { shouldRejectRateLimitedRequest } from "./rate-limit-policy";

test("rejects a request after the rate limit is exhausted", () => {
  assert.equal(shouldRejectRateLimitedRequest({ success: false }), true);
});

test("allows a request while rate-limit capacity remains", () => {
  assert.equal(shouldRejectRateLimitedRequest({ success: true }), false);
});
