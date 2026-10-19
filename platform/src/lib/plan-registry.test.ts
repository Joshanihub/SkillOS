import assert from "node:assert/strict";
import test from "node:test";
import { isPlan, PLAN_IDS, resolveEffectivePlan } from "./plan-registry";

test("plan registry accepts only canonical plans", () => {
  assert.deepEqual(PLAN_IDS, ["free", "pro", "team", "enterprise"]);
  assert.equal(isPlan("enterprise"), true);
  assert.equal(isPlan("owner"), false);
});

test("access overrides take precedence without consulting authorization role", () => {
  assert.equal(resolveEffectivePlan("free", "pro"), "pro");
  assert.equal(resolveEffectivePlan("enterprise", "free"), "free");
  assert.equal(resolveEffectivePlan("pro", "invalid"), "pro");
  assert.equal(resolveEffectivePlan(undefined, undefined), "free");
});
