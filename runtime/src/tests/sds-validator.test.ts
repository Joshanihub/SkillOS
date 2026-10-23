import assert from "node:assert/strict";
import test from "node:test";

import { enforceSDSCompliance, validateSDS } from "../sds-validator.js";
import { ParsedSkill, SDSValidationError } from "../types.js";

function createSkill(overrides: Partial<ParsedSkill> = {}): ParsedSkill {
  return {
    metadata: {
      skill_name: "test-skill",
      display_name: "Test Skill",
      version: "1.0.0",
      status: "stable",
      domain: "testing",
      subdomain: "validation",
      tier: 0,
      access_level: "ordinary",
      license: "MIT",
      created: "2026-08-08",
      last_reviewed: "2026-08-08",
      languages: ["en"],
      platforms: ["mcp"],
      temperature_mode: "conservative",
      confidence_threshold: 0.9,
      dependencies: [],
      compatible_with: [],
      maintainer: "SkillOS Labs Inc",
      contributors: [],
    },
    raw_content: "",
    file_path: "/registry/test-skill.md",
    is_archived: false,
    components: {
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
    },
    collaboration_contract_raw: "",
    validation_record_raw: "result: passed",
    ...overrides,
  };
}

test("accepts a complete stable skill", () => {
  const result = validateSDS(createSkill());

  assert.deepEqual(result, {
    valid: true,
    skill_name: "test-skill",
    missing_components: [],
    warnings: [],
  });
  assert.doesNotThrow(() => enforceSDSCompliance(createSkill()));
});

test("reports every missing SDS component and blocks activation", () => {
  const skill = createSkill({
    components: {
      ...createSkill().components,
      metadata: false,
      decision_engine: false,
      safety_layer: false,
    },
  });

  const result = validateSDS(skill);

  assert.equal(result.valid, false);
  assert.deepEqual(result.missing_components, [
    "Component 1 — Skill Metadata",
    "Component 5 — Decision Engine",
    "Component 11 — Safety Layer",
  ]);
  assert.throws(
    () => enforceSDSCompliance(skill),
    (error: unknown) =>
      error instanceof SDSValidationError &&
      error.skill_name === "test-skill" &&
      error.missing_components.length === 3,
  );
});

test("keeps experimental and pending-record concerns as non-blocking warnings", () => {
  const skill = createSkill({
    metadata: { ...createSkill().metadata, status: "experimental" },
    validation_record_raw: "result: pending",
  });

  const result = validateSDS(skill);

  assert.equal(result.valid, true);
  assert.equal(result.warnings.length, 2);
  assert.match(result.warnings[0], /experimental/i);
  assert.match(result.warnings[1], /pending/i);
});
