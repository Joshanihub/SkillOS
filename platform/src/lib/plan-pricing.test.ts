import assert from "node:assert/strict";
import test from "node:test";
import { PLAN_PRICING, priceForInterval } from "./plan-pricing";

test("approved USD plan prices preserve the two-month-free annual policy", () => {
  assert.equal(PLAN_PRICING.pro.monthlyUsd, 19);
  assert.equal(PLAN_PRICING.pro.annualUsd, 190);
  assert.equal(PLAN_PRICING.team.monthlyUsd, 79);
  assert.equal(PLAN_PRICING.team.annualUsd, 790);
  assert.equal(priceForInterval("pro", "annual"), 190);
  assert.equal(priceForInterval("team", "monthly"), 79);
});
