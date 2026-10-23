import assert from "node:assert/strict";
import { test } from "node:test";
import { checkExecutionLimits, SkillManifestSchema, type SkillManifest } from "./skill-manifest";

const minimalManifest = { limits: {} } as SkillManifest;

test("execution limit check allows an unbounded manifest", async () => {
  assert.deepEqual(await checkExecutionLimits(minimalManifest, "ordinary_skill"), { allowed: true });
});

test("per-execution cost limits require measured cost and enforce the boundary", async () => {
  const manifest = { limits: { maxCostPerExecution: 1 } } as SkillManifest;
  assert.equal((await checkExecutionLimits(manifest, "paid_skill")).allowed, false);
  assert.equal((await checkExecutionLimits(manifest, "paid_skill", 1)).allowed, true);
  assert.equal((await checkExecutionLimits(manifest, "paid_skill", 1.01)).allowed, false);
  assert.equal((await checkExecutionLimits(manifest, "paid_skill", 0)).allowed, true);
});

test("time-window limits fail closed until execution history is queryable", async () => {
  const hourly = { limits: { maxExecutionsPerHour: 10 } } as SkillManifest;
  const dailySpend = { limits: { maxCostPerDay: 5 } } as SkillManifest;
  assert.equal((await checkExecutionLimits(hourly, "rate_limited_skill", 0)).allowed, false);
  assert.equal((await checkExecutionLimits(dailySpend, "spend_limited_skill", 0)).allowed, false);
});

test("manifest schema rejects negative cost and invalid execution limits", () => {
  const base = {
    skillName: "test_skill",
    manifestVersion: "1.0.0",
    skillVersion: "1.0.0",
    description: "A test skill.",
    allowedActions: [],
    deniedActions: [],
  };
  assert.equal(SkillManifestSchema.safeParse({ ...base, limits: { maxCostPerExecution: -1 } }).success, false);
  assert.equal(SkillManifestSchema.safeParse({ ...base, limits: { maxExecutionsPerHour: 0 } }).success, false);
});
