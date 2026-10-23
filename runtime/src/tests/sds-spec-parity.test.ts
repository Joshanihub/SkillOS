/**
 * SDS Spec-Parity & Rule Fixture Tests
 *
 * Phase 1 requirements:
 *   1. Golden parity: validator output for every registry skill is byte-identical
 *      to tests/fixtures/sds-golden-1.0.json (0 differences).
 *   2. Component presence negative fixtures: each of the 13 components emits the
 *      exact golden label string when missing.
 *   3. Rule negative fixtures: every rule in the spec (rule_c7_min_items,
 *      rule_c13_min_scenarios) has a negative fixture, and the test asserts
 *      that exact ruleId fires.
 *   4. Positive fixture: passes all rules with zero findings.
 *   5. Non-blocking warning strings match golden baseline.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { validateSDS, enforceSDSCompliance, evaluateSDSRules, COMPONENT_LABELS } from "../sds-validator.js";
import { ParsedSkill, SDSValidationError } from "../types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = fs.existsSync(path.resolve(__dirname, "fixtures"))
  ? path.resolve(__dirname, "fixtures")
  : path.resolve(__dirname, "../../src/tests/fixtures");
const GOLDEN_PATH = path.resolve(__dirname, "../../../tests/fixtures/sds-golden-1.0.json");
const REGISTRY_ROOT = path.resolve(__dirname, "../../../registry");

// ─── Helpers ──────────────────────────────────────────────────────────────────

function allTrue(): ParsedSkill["components"] {
  return {
    metadata: true,
    identity: true,
    knowledge_taxonomy: true,
    capability_boundaries: true,
    decision_engine: true,
    constraint_matrix: true,
    failure_mode_library: true,
    quality_gates: true,
    output_templates: true,
    ethical_constraints: true,
    safety_layer: true,
    collaboration_contract: true,
    validation_record: true,
  };
}

function createSkill(overrides: Partial<ParsedSkill> = {}): ParsedSkill {
  return {
    metadata: {
      skill_name: "fixture_skill",
      display_name: "Fixture Skill",
      version: "1.0.0",
      status: "stable",
      domain: "testing",
      subdomain: "sds-parity",
      tier: 0,
      access_level: "ordinary",
      license: "MIT",
      created: "2026-10-06",
      last_reviewed: "2026-10-06",
      languages: ["en"],
      platforms: ["mcp"],
      temperature_mode: "conservative",
      confidence_threshold: 0.95,
      dependencies: [],
      compatible_with: [],
      maintainer: "SkillOS Labs Inc",
      contributors: [],
    },
    raw_content: "",
    file_path: "/registry/fixture_skill.md",
    is_archived: false,
    components: allTrue(),
    collaboration_contract_raw: "",
    validation_record_raw: "result: passed",
    ...overrides,
  };
}

// ─── 1. Per-Component Missing Negative Fixtures ────────────────────────────────

const componentKeys = Object.keys(COMPONENT_LABELS) as (keyof ParsedSkill["components"])[];

for (const key of componentKeys) {
  const expectedLabel = COMPONENT_LABELS[key];
  const componentNumber = expectedLabel.match(/Component (\d+)/)?.[1] ?? "?";

  test(`negative fixture: missing ${key} (C${componentNumber}) emits exact golden label`, () => {
    const skill = createSkill({
      components: { ...allTrue(), [key]: false },
    });

    const result = validateSDS(skill);

    assert.equal(result.valid, false, `Expected invalid when ${key} is missing`);
    assert.equal(result.missing_components.length, 1, `Expected exactly 1 missing component`);
    assert.equal(
      result.missing_components[0],
      expectedLabel,
      `Label mismatch for ${key}:\n  got:      ${result.missing_components[0]}\n  expected: ${expectedLabel}`
    );

    assert.throws(
      () => enforceSDSCompliance(skill),
      (err: unknown) => {
        assert.ok(err instanceof SDSValidationError, "Must throw SDSValidationError");
        assert.equal(err.skill_name, "fixture_skill");
        assert.deepEqual(err.missing_components, [expectedLabel]);
        return true;
      }
    );
  });
}

// ─── 2. All Components Missing Negative Fixture ────────────────────────────────

test("negative fixture: all 13 components missing reports all golden labels in order", () => {
  const noneTrue = Object.fromEntries(componentKeys.map((k) => [k, false])) as ParsedSkill["components"];
  const skill = createSkill({ components: noneTrue });

  const result = validateSDS(skill);

  assert.equal(result.valid, false);
  assert.equal(result.missing_components.length, 13);

  componentKeys.forEach((key, i) => {
    assert.equal(
      result.missing_components[i],
      COMPONENT_LABELS[key],
      `Position ${i} label mismatch for ${key}`
    );
  });
});

// ─── 3. Complete Skill Positive Control ───────────────────────────────────────

test("positive fixture: all components present produces valid result with zero missing", () => {
  const skill = createSkill();
  const result = validateSDS(skill);
  assert.equal(result.valid, true);
  assert.deepEqual(result.missing_components, []);
  assert.doesNotThrow(() => enforceSDSCompliance(skill));
});

// ─── 4. Non-Blocking Warning Strings ──────────────────────────────────────────

test("deprecated status produces exact golden warning string", () => {
  const skill = createSkill({ metadata: { ...createSkill().metadata, status: "deprecated" } });
  const result = validateSDS(skill);
  assert.equal(result.valid, true);
  assert.equal(result.warnings.length, 1);
  assert.equal(
    result.warnings[0],
    "This skill is deprecated. Check the Validation Record for the recommended successor."
  );
});

test("experimental status produces exact golden warning string", () => {
  const skill = createSkill({ metadata: { ...createSkill().metadata, status: "experimental" } });
  const result = validateSDS(skill);
  assert.equal(result.valid, true);
  assert.equal(result.warnings.length, 1);
  assert.equal(
    result.warnings[0],
    "This skill is experimental. Validation results may be incomplete. Use in production with caution."
  );
});

test("pending validation_record produces exact golden warning string", () => {
  const skill = createSkill({ validation_record_raw: "result: pending" });
  const result = validateSDS(skill);
  assert.equal(result.valid, true);
  assert.equal(result.warnings.length, 1);
  assert.equal(
    result.warnings[0],
    "Validation Record contains pending test results. This skill has not been fully validated."
  );
});

// ─── 5. Spec Rule Negative Fixtures (exact ruleId assertion) ─────────────────

test("negative fixture: rule_c7_min_items fires when failure modes < 15", () => {
  const fixturePath = path.join(FIXTURES_DIR, "negative-rule-c7-min-items.md");
  assert.ok(fs.existsSync(fixturePath), `Fixture file must exist at ${fixturePath}`);
  const content = fs.readFileSync(fixturePath, "utf-8");

  const findings = evaluateSDSRules(content);

  const c7Finding = findings.find((f) => f.ruleId === "rule_c7_min_items");
  assert.ok(c7Finding, "Expected rule_c7_min_items to fire");
  assert.equal(c7Finding.ruleId, "rule_c7_min_items");
  assert.equal(c7Finding.severity, "warn");
  assert.equal(c7Finding.componentKey, "failure_mode_library");
  assert.equal(c7Finding.actualCount, 2);
  assert.equal(c7Finding.expectedCount, 15);
});

test("negative fixture: rule_c13_min_scenarios fires when scenarios < 3", () => {
  const fixturePath = path.join(FIXTURES_DIR, "negative-rule-c13-min-scenarios.md");
  assert.ok(fs.existsSync(fixturePath), `Fixture file must exist at ${fixturePath}`);
  const content = fs.readFileSync(fixturePath, "utf-8");

  const findings = evaluateSDSRules(content);

  const c13Finding = findings.find((f) => f.ruleId === "rule_c13_min_scenarios");
  assert.ok(c13Finding, "Expected rule_c13_min_scenarios to fire");
  assert.equal(c13Finding.ruleId, "rule_c13_min_scenarios");
  assert.equal(c13Finding.severity, "warn");
  assert.equal(c13Finding.componentKey, "validation_record");
  assert.equal(c13Finding.actualCount, 1);
  assert.equal(c13Finding.expectedCount, 3);
});

test("positive fixture: failure-mode IDs and scenario names satisfy canonical count rules", () => {
  const fixturePath = path.join(FIXTURES_DIR, "positive-all-rules.md");
  assert.ok(fs.existsSync(fixturePath), `Fixture file must exist at ${fixturePath}`);
  const content = fs.readFileSync(fixturePath, "utf-8");
  const findings = evaluateSDSRules(content);

  assert.equal(findings.some((finding) => finding.ruleId === "rule_c7_min_items"), false);
  assert.equal(findings.some((finding) => finding.ruleId === "rule_c13_min_scenarios"), false);
});

test("positive fixture: positive-all-rules passes with 0 rule findings", () => {
  const fixturePath = path.join(FIXTURES_DIR, "positive-all-rules.md");
  assert.ok(fs.existsSync(fixturePath), `Fixture file must exist at ${fixturePath}`);
  const content = fs.readFileSync(fixturePath, "utf-8");

  const findings = evaluateSDSRules(content);
  assert.deepEqual(findings, [], "Expected zero rule findings for complete positive fixture");
});

// ─── 6. Golden Baseline Verification ─────────────────────────────────────────

test("golden parity: validateSDS matches the committed registry baseline with 0 diffs", () => {
  assert.ok(fs.existsSync(GOLDEN_PATH), `Golden baseline file must exist at ${GOLDEN_PATH}`);
  const golden = JSON.parse(fs.readFileSync(GOLDEN_PATH, "utf-8"));
  const registrySkillCount = fs.readdirSync(REGISTRY_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^tier-[0-4]$/.test(entry.name))
    .reduce((total, tier) => {
      const tierPath = path.join(REGISTRY_ROOT, tier.name);
      return total + fs.readdirSync(tierPath).filter((file) => file.endsWith(".md") && file !== "README.md").length;
    }, 0);

  assert.equal(golden.summary.total_skills, registrySkillCount);
  assert.equal(golden.summary.valid, registrySkillCount);
  assert.equal(golden.summary.invalid, 0);

  // For each skill in the golden baseline, re-evaluate and assert identical output
  for (const entry of golden.skills) {
    const filePath = path.join(REGISTRY_ROOT, entry.file);
    assert.ok(fs.existsSync(filePath), `Registry file must exist: ${filePath}`);

    // Create ParsedSkill matching how loader and golden script detect components
    const skillComponents = Object.fromEntries(
      Object.entries(entry.components).map(([k, v]) => [k, (v as { detected: boolean }).detected])
    ) as ParsedSkill["components"];

    const parsed: ParsedSkill = {
      metadata: {
        skill_name: entry.skill_name,
        display_name: entry.display_name,
        version: entry.version,
        status: entry.status as "stable" | "beta" | "experimental" | "deprecated",
        domain: "governed",
        subdomain: "registry",
        tier: parseInt(entry.tier.replace("tier-", ""), 10) as 0 | 1 | 2 | 3 | 4,
        access_level: "ordinary",
        license: "Proprietary",
        created: "2026-09-01",
        last_reviewed: "2026-09-01",
        languages: ["en"],
        platforms: ["mcp"],
        temperature_mode: "conservative",
        confidence_threshold: 0.95,
        dependencies: [],
        compatible_with: [],
        maintainer: "SkillOS Labs Inc",
        contributors: [],
      },
      raw_content: "",
      file_path: filePath,
      is_archived: false,
      components: skillComponents,
      collaboration_contract_raw: "",
      validation_record_raw: "result: passed",
    };

    const actual = validateSDS(parsed);

    // Byte-identical validation output
    assert.equal(actual.valid, entry.validation.valid, `valid mismatch for ${entry.skill_name}`);
    assert.equal(actual.skill_name, entry.validation.skill_name, `skill_name mismatch for ${entry.skill_name}`);
    assert.deepEqual(actual.missing_components, entry.validation.missing_components, `missing_components mismatch for ${entry.skill_name}`);
    assert.deepEqual(actual.warnings, entry.validation.warnings, `warnings mismatch for ${entry.skill_name}`);
  }
});
