import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  detectComponents,
  generatePartitionedBundles,
  generateSkillsBundle,
  hasValidSkillMetadata,
  loadRegistry,
  loadRegistryFromFiles,
  loadSkillOnDemand,
  loadTierBundle,
  resolveRegistryRoot,
  resolveSkillAccessLevel,
} from "../skill-loader.js";

import { validateSDS } from "../sds-validator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REGISTRY_ROOT = resolveRegistryRoot(__dirname);

const completeMetadata = `---
skill_name: risk_review
version: 1.2.3
tier: 2
domain: finance
---
`;

test("recognizes Component 1 only when required frontmatter fields are present", () => {
  assert.equal(hasValidSkillMetadata(completeMetadata), true);
  assert.equal(detectComponents(completeMetadata).metadata, true);
  assert.equal(hasValidSkillMetadata("## Component 1: Skill Metadata\nskill_name: risk_review"), false);
  assert.equal(detectComponents("## Component 1: Skill Metadata\nskill_name: risk_review").metadata, false);
});

test("rejects incomplete and malformed metadata fields", () => {
  assert.equal(hasValidSkillMetadata(`---\nskill_name: risk_review\nversion: 1.2\ntier: 2\ndomain: finance\n---`), false);
  assert.equal(hasValidSkillMetadata(`---\nskill_name: risk_review\nversion: 1.2.3\ntier: 5\ndomain: finance\n---`), false);
  assert.equal(hasValidSkillMetadata(`---\nskill_name: risk_review\nversion: 1.2.3\ntier: 2\ndomain: \n---`), false);
});

test("uses tier defaults and denies invalid explicit access levels", () => {
  assert.equal(resolveSkillAccessLevel(undefined, 3), "ordinary");
  assert.equal(resolveSkillAccessLevel(undefined, 4), "enterprise_only");
  assert.equal(resolveSkillAccessLevel("core", 0), "ordinary");
  assert.equal(resolveSkillAccessLevel("premium", 1), "premium");
  assert.equal(resolveSkillAccessLevel("unknown", 1), "invalid");
});

test("refuses to load an archived source changed after the integrity manifest was created", async () => {
  const isolatedRegistryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "skillos-registry-integrity-"));
  try {
    fs.cpSync(REGISTRY_ROOT, isolatedRegistryRoot, { recursive: true });
    const archivedSource = path.join(isolatedRegistryRoot, "archive", "tier-0", "software-architect-v1.0.3.md");
    assert.ok(fs.existsSync(archivedSource), "the archived source used by the integrity check must exist");
    fs.appendFileSync(archivedSource, "\nTampered after release.\n", "utf8");

    await assert.rejects(loadRegistry(isolatedRegistryRoot), /archive integrity check failed.*software-architect-v1\.0\.3\.md/);
  } finally {
    fs.rmSync(isolatedRegistryRoot, { recursive: true, force: true });
  }
});

test("refuses to load when a manifest-listed archived source is missing", async () => {
  const isolatedRegistryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "skillos-registry-missing-"));
  try {
    fs.cpSync(REGISTRY_ROOT, isolatedRegistryRoot, { recursive: true });
    fs.rmSync(path.join(isolatedRegistryRoot, "archive", "tier-0", "software-architect-v1.0.3.md"));

    await assert.rejects(loadRegistry(isolatedRegistryRoot), /integrity manifest lists missing source files/);
  } finally {
    fs.rmSync(isolatedRegistryRoot, { recursive: true, force: true });
  }
});

test("loads every bundled skill only after source integrity and 13-component checks pass", async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(REGISTRY_ROOT, "skill-integrity-manifest.json"), "utf8")) as { files: Record<string, string> };
  const registry = await loadRegistry(REGISTRY_ROOT);
  const activeSkills = [...registry.entries()].filter(([key]) => !key.includes("@"));
  const activeManifestFiles = Object.keys(manifest.files).filter((file) => /^tier-[0-4]\//.test(file));
  const archivedManifestFiles = Object.keys(manifest.files).filter((file) => /^archive\/tier-[0-4]\//.test(file));
  const archivedSkills = [...registry.entries()].filter(([key]) => key.includes("@"));

  assert.equal(activeSkills.length, activeManifestFiles.length);
  assert.equal(archivedSkills.length, archivedManifestFiles.length);
  assert.ok(activeSkills.length > 0);
  const archivedArchitect = registry.get("software_architect@1.0.3");
  assert.ok(archivedArchitect, "the superseded Software Architect release must be present in the versioned archive");
  assert.equal(archivedArchitect.is_archived, true);
  for (const [, skill] of activeSkills) {
    assert.equal(validateSDS(skill).valid, true, `${skill.metadata.skill_name} must pass all structural presence checks`);
  }
});

test("resolveRegistryRoot respects explicit REGISTRY_PATH and detects canonical root", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "skillos-reg-root-"));
  try {
    const originalEnv = process.env.REGISTRY_PATH;
    try {
      process.env.REGISTRY_PATH = tempDir;
      assert.equal(resolveRegistryRoot(__dirname), tempDir, "explicit REGISTRY_PATH should override default candidates");
    } finally {
      if (originalEnv !== undefined) {
        process.env.REGISTRY_PATH = originalEnv;
      } else {
        delete process.env.REGISTRY_PATH;
      }
    }

    const resolved = resolveRegistryRoot(__dirname);
    assert.ok(fs.existsSync(path.join(resolved, "skill-integrity-manifest.json")), "resolved root must contain manifest");
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("loads registry via pre-compiled SkillsBundle and falls back when manifest changes", async () => {
  const isolatedRegistryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "skillos-bundle-test-"));
  try {
    fs.cpSync(REGISTRY_ROOT, isolatedRegistryRoot, { recursive: true });

    // Generate pre-compiled bundle in isolated root
    const bundle = await generateSkillsBundle(isolatedRegistryRoot);
    const bundlePath = path.join(isolatedRegistryRoot, "skills-bundle.json");
    fs.writeFileSync(bundlePath, JSON.stringify(bundle, null, 2), "utf8");

    // Load registry with preferBundle: true - should take the bundle fast path
    const loadedFromBundle = await loadRegistry(isolatedRegistryRoot, { preferBundle: true });
    const loadedFromFiles = await loadRegistryFromFiles(isolatedRegistryRoot);

    assert.equal(loadedFromBundle.size, loadedFromFiles.size);
    for (const [key, skill] of loadedFromFiles) {
      const bundleSkill = loadedFromBundle.get(key);
      assert.ok(bundleSkill, `Skill ${key} must exist in bundle`);
      assert.equal(bundleSkill.metadata.skill_name, skill.metadata.skill_name);
      assert.equal(bundleSkill.metadata.version, skill.metadata.version);
      assert.equal(bundleSkill.metadata.tier, skill.metadata.tier);
    }

    // Now tamper with the manifest schema to change the hash and invalidate schema
    const manifestPath = path.join(isolatedRegistryRoot, "skill-integrity-manifest.json");
    const manifestContent = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifestContent.schemaVersion = 999;
    fs.writeFileSync(manifestPath, JSON.stringify(manifestContent, null, 2), "utf8");

    // The bundle hash will no longer match the current manifest hash, so loadRegistry
    // must detect the mismatch and fall back to file loading (which will fail due to invalid schema)
    await assert.rejects(
      loadRegistry(isolatedRegistryRoot, { preferBundle: true }),
      /Skill registry integrity manifest has an unsupported schema|refusing to load/,
      "loadRegistry must fall back to file verification and reject when manifest is invalid"
    );
  } finally {
    fs.rmSync(isolatedRegistryRoot, { recursive: true, force: true });
  }
});

// ─── FS-20: Partitioned Tier Bundle Tests ─────────────────────────────────────

test("generatePartitionedBundles produces valid manifest and per-tier bundles", async () => {
  const isolatedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "skillos-partitioned-"));
  try {
    fs.cpSync(REGISTRY_ROOT, isolatedRoot, { recursive: true });

    const { manifest, tierBundles } = await generatePartitionedBundles(isolatedRoot);

    // Manifest shape
    assert.equal(manifest.schemaVersion, 1);
    assert.ok(typeof manifest.integrityManifestHash === "string" && manifest.integrityManifestHash.length === 64, "manifest must carry 64-char SHA-256");
    assert.ok(manifest.totalSkills > 0, "must index at least one skill");
    assert.ok(Object.keys(manifest.tiers).length >= 2, "must produce at least 2 tier bundles");

    // Every tier listed in manifest must have a corresponding tierBundles entry
    for (const tierName of Object.keys(manifest.tiers)) {
      assert.ok(tierBundles[tierName], `tierBundles must contain entry for tier '${tierName}'`);
      const tb = tierBundles[tierName];
      assert.equal(tb.schemaVersion, 1);
      assert.equal(tb.integrityManifestHash, manifest.integrityManifestHash, `${tierName} must carry same integrity hash as manifest`);
      assert.ok(Array.isArray(tb.skills));
      assert.equal(tb.skillCount, tb.skills.length);
      assert.equal(manifest.tiers[tierName].skillCount, tb.skills.length);
    }

    // skillToTier index must cover every skill in every tier
    const allKeys = Object.values(tierBundles).flatMap((tb) => tb.skills.map((e) => e.key));
    for (const key of allKeys) {
      assert.ok(manifest.skillToTier[key] !== undefined, `skillToTier must map '${key}' to a tier`);
    }
  } finally {
    fs.rmSync(isolatedRoot, { recursive: true, force: true });
  }
});

test("loadTierBundle reads a specific tier bundle file and returns matching skills", async () => {
  const isolatedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "skillos-loadtier-"));
  try {
    fs.cpSync(REGISTRY_ROOT, isolatedRoot, { recursive: true });

    // Write tier bundles to isolated root first
    const { manifest, tierBundles } = await generatePartitionedBundles(isolatedRoot);
    const bundlesDir = path.join(isolatedRoot, "bundles");
    fs.mkdirSync(bundlesDir, { recursive: true });
    fs.writeFileSync(path.join(bundlesDir, "bundle-manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
    for (const [tierName, tb] of Object.entries(tierBundles)) {
      fs.writeFileSync(path.join(bundlesDir, `${tierName}.bundle.json`), JSON.stringify(tb, null, 2), "utf8");
    }

    // loadTierBundle for a non-empty tier
    const nonEmptyTier = Object.keys(manifest.tiers).find((t) => manifest.tiers[t].skillCount > 0);
    assert.ok(nonEmptyTier, "need at least one non-empty tier for this test");
    const tierMap = await loadTierBundle(isolatedRoot, nonEmptyTier, manifest.integrityManifestHash);

    assert.equal(tierMap.size, manifest.tiers[nonEmptyTier].skillCount,
      `loadTierBundle must return ${manifest.tiers[nonEmptyTier].skillCount} skills for ${nonEmptyTier}`);

    // All returned skills must belong to the correct tier
    for (const [key] of tierMap) {
      assert.equal(manifest.skillToTier[key], nonEmptyTier, `skill '${key}' must map back to ${nonEmptyTier}`);
    }

    // Hash mismatch must throw (stale cache)
    await assert.rejects(
      loadTierBundle(isolatedRoot, nonEmptyTier, "0".repeat(64)),
      /mismatched manifest hash|stale/,
      "loadTierBundle must throw when integrity hash mismatches"
    );

    // Missing tier returns empty map (not an error)
    const emptyMap = await loadTierBundle(isolatedRoot, "tier-99", manifest.integrityManifestHash);
    assert.equal(emptyMap.size, 0, "loadTierBundle for unknown tier must return empty map");
  } finally {
    fs.rmSync(isolatedRoot, { recursive: true, force: true });
  }
});

test("loadSkillOnDemand returns a skill on cache miss and null for unknown key", async () => {
  const isolatedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "skillos-ondemand-"));
  try {
    fs.cpSync(REGISTRY_ROOT, isolatedRoot, { recursive: true });

    const { manifest, tierBundles } = await generatePartitionedBundles(isolatedRoot);
    const bundlesDir = path.join(isolatedRoot, "bundles");
    fs.mkdirSync(bundlesDir, { recursive: true });
    fs.writeFileSync(path.join(bundlesDir, "bundle-manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
    for (const [tierName, tb] of Object.entries(tierBundles)) {
      fs.writeFileSync(path.join(bundlesDir, `${tierName}.bundle.json`), JSON.stringify(tb, null, 2), "utf8");
    }

    // Pick an active skill key from the manifest
    const activeKey = Object.keys(manifest.skillToTier).find((k) => !k.includes("@"));
    assert.ok(activeKey, "need at least one active skill key");

    // First call: cold — reads from tier bundle
    const skill = await loadSkillOnDemand(isolatedRoot, activeKey);
    assert.ok(skill !== null, `loadSkillOnDemand must resolve '${activeKey}'`);
    assert.ok(typeof skill!.metadata.skill_name === "string");

    // Second call: same key — should return same result (idempotent)
    const skillAgain = await loadSkillOnDemand(isolatedRoot, activeKey);
    assert.ok(skillAgain !== null);
    assert.equal(skillAgain!.metadata.skill_name, skill!.metadata.skill_name);

    // Unknown key returns null
    const missing = await loadSkillOnDemand(isolatedRoot, "nonexistent_skill_key_xyz");
    assert.equal(missing, null, "loadSkillOnDemand must return null for unknown key");
  } finally {
    fs.rmSync(isolatedRoot, { recursive: true, force: true });
  }
});


test("loadRegistry with options.tiers loads only requested tiers from partitioned bundles", async () => {
  const isolatedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "skillos-tier-filter-"));
  try {
    fs.cpSync(REGISTRY_ROOT, isolatedRoot, { recursive: true });

    const { manifest, tierBundles } = await generatePartitionedBundles(isolatedRoot);
    const bundlesDir = path.join(isolatedRoot, "bundles");
    fs.mkdirSync(bundlesDir, { recursive: true });
    fs.writeFileSync(path.join(bundlesDir, "bundle-manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
    for (const [tierName, tb] of Object.entries(tierBundles)) {
      fs.writeFileSync(path.join(bundlesDir, `${tierName}.bundle.json`), JSON.stringify(tb, null, 2), "utf8");
    }

    // Identify non-empty tiers
    const nonEmptyTiers = Object.keys(manifest.tiers).filter((t) => manifest.tiers[t].skillCount > 0);
    assert.ok(nonEmptyTiers.length >= 2, "need at least 2 populated tiers for filter test");
    const [onlyTier] = nonEmptyTiers;

    // Load only one tier — registry must contain exactly that tier's skills
    const partial = await loadRegistry(isolatedRoot, { preferBundle: true, tiers: [onlyTier] });
    const expectedCount = manifest.tiers[onlyTier].skillCount;
    assert.equal(partial.size, expectedCount,
      `Tier-filtered load must return exactly ${expectedCount} skills for tier '${onlyTier}', got ${partial.size}`);

    // Every returned skill must belong to the requested tier
    for (const [key] of partial) {
      assert.equal(manifest.skillToTier[key], onlyTier, `Skill '${key}' must map to tier '${onlyTier}'`);
    }

    // Full load (no tiers filter) must return all skills
    const full = await loadRegistry(isolatedRoot, { preferBundle: true });
    assert.equal(full.size, manifest.totalSkills);
  } finally {
    fs.rmSync(isolatedRoot, { recursive: true, force: true });
  }
});

test("loadRegistry falls back from stale partitioned bundles to fresh file parsing", async () => {
  const isolatedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "skillos-stale-bundle-"));
  try {
    fs.cpSync(REGISTRY_ROOT, isolatedRoot, { recursive: true });

    const { manifest, tierBundles } = await generatePartitionedBundles(isolatedRoot);
    const bundlesDir = path.join(isolatedRoot, "bundles");
    fs.mkdirSync(bundlesDir, { recursive: true });

    // Write a bundle-manifest.json with a deliberately wrong integrity hash
    const staleManifest = { ...manifest, integrityManifestHash: "0".repeat(64) };
    fs.writeFileSync(path.join(bundlesDir, "bundle-manifest.json"), JSON.stringify(staleManifest, null, 2), "utf8");
    for (const [tierName, tb] of Object.entries(tierBundles)) {
      fs.writeFileSync(path.join(bundlesDir, `${tierName}.bundle.json`), JSON.stringify(tb, null, 2), "utf8");
    }

    // Also write the monolithic bundle with the same stale hash so both fast-paths are invalidated
    const staleBundle = { schemaVersion: 1, generatedAt: new Date().toISOString(), skillCount: 0, integrityManifestHash: "0".repeat(64), skills: [] };
    fs.writeFileSync(path.join(isolatedRoot, "skills-bundle.json"), JSON.stringify(staleBundle, null, 2), "utf8");

    // loadRegistry must fall back to file parsing and return a healthy registry
    const registry = await loadRegistry(isolatedRoot, { preferBundle: true });
    assert.ok(registry.size > 0, "stale-bundle fallback must parse files and return active skills");

    // The fallback result must match a raw file load
    const fromFiles = await loadRegistryFromFiles(isolatedRoot);
    assert.equal(registry.size, fromFiles.size, "fallback result must match direct file load");
  } finally {
    fs.rmSync(isolatedRoot, { recursive: true, force: true });
  }
});
