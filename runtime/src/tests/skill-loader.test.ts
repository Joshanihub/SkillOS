import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  detectComponents,
  generateSkillsBundle,
  hasValidSkillMetadata,
  loadRegistry,
  loadRegistryFromFiles,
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

