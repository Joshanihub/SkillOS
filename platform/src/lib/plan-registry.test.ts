import assert from "node:assert/strict";
import test from "node:test";
import { isFounderPlanSelectionActive, isPlan, PLAN_IDS, resolveEffectivePlan, resolveFounderSelectedPlan } from "./plan-registry";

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

test("founder plan selection is active only inside its configured interval", () => {
  const now = new Date("2026-10-19T12:00:00.000Z");
  const selection = { plan: "enterprise", startsAt: new Date("2026-10-01T00:00:00.000Z"), endsAt: new Date("2026-11-01T00:00:00.000Z") };
  assert.equal(isFounderPlanSelectionActive(selection, now), true);
  assert.equal(resolveFounderSelectedPlan("free", null, selection, now), "enterprise");
  assert.equal(resolveFounderSelectedPlan("free", "pro", { ...selection, endsAt: new Date("2026-10-19T11:59:59.000Z") }, now), "pro");
});

test("a founder plan can be explicitly non-expiring", () => {
  const selection = { plan: "free", startsAt: new Date("2026-10-01T00:00:00.000Z"), endsAt: null };
  assert.equal(isFounderPlanSelectionActive(selection, new Date("2036-10-01T00:00:00.000Z")), true);
});
