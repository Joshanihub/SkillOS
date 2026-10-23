import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import {
  checkExecutionLimits,
  MAX_SKILL_MANIFEST_ITEM_LENGTH,
  MAX_SKILL_MANIFEST_ITEMS,
  SkillManifestSchema,
  loadSkillManifest,
  type SkillManifest,
} from "./skill-manifest";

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

test("manifest lists enforce declared item and count boundaries", () => {
  const base = {
    skillName: "test_skill",
    manifestVersion: "1.0.0",
    skillVersion: "1.0.0",
    description: "A test skill.",
    allowedActions: Array.from({ length: MAX_SKILL_MANIFEST_ITEMS }, () => "x".repeat(MAX_SKILL_MANIFEST_ITEM_LENGTH)),
  };

  assert.equal(SkillManifestSchema.safeParse(base).success, true);

  const oversized = {
    ...base,
    allowedActions: Array.from({ length: MAX_SKILL_MANIFEST_ITEMS + 1 }, () => "x".repeat(MAX_SKILL_MANIFEST_ITEM_LENGTH + 1)),
  };
  const parsed = SkillManifestSchema.safeParse(oversized);

  assert.equal(parsed.success, false);
  if (!parsed.success) {
    assert.ok(parsed.error.issues.some((issue) => issue.path[0] === "allowedActions" && issue.code === "too_big"));
  }
});

test("all bundled root-registry manifests remain valid under the new resource bounds", async () => {
  const registryPath = path.resolve(process.cwd(), "../registry");
  const tierEntries = await readdir(registryPath, { withFileTypes: true });
  const manifestPaths = await Promise.all(tierEntries
    .filter((entry) => entry.isDirectory())
    .map(async (tier) => (await readdir(path.join(registryPath, tier.name)))
      .filter((name) => name.endsWith(".manifest.yaml"))
      .map((name) => path.join(registryPath, tier.name, name))))
    .then((paths) => paths.flat());

  assert.ok(manifestPaths.length > 0, "the root registry should contain bundled manifests");
  for (const manifestPath of manifestPaths) {
    const loaded = await loadSkillManifest(manifestPath);
    assert.equal(loaded.success, true, `${manifestPath} must fit the bounded manifest schema: ${loaded.success ? "" : loaded.error}`);
  }
});
