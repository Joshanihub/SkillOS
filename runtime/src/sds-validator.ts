/**
 * SkillOS MCP Runtime — SDS Validator
 *
 * Validates a parsed skill against the 13-component Skill Definition Standard.
 * The runtime enforces this at activation time — not just at PR review time.
 * A skill with missing components cannot be activated.
 */

import { ParsedSkill, SDSValidationError, SDSValidationResult } from "./types.js";

// ─── Component Labels (human-readable names for error messages) ───────────────

const COMPONENT_LABELS: Record<keyof ParsedSkill["components"], string> = {
  identity:               "Component 2 — Professional Identity",
  knowledge_taxonomy:     "Component 3 — Knowledge Taxonomy",
  capability_boundaries:  "Component 4 — Capability Boundaries",
  decision_engine:        "Component 5 — Decision Engine",
  constraint_matrix:      "Component 6 — Constraint Matrix",
  failure_mode_library:   "Component 7 — Failure Mode Library",
  quality_gates:          "Component 8 — Quality Gates",
  output_templates:       "Component 9 — Output Templates",
  ethical_constraints:    "Component 10 — Ethical Constraint Layer",
  safety_layer:           "Component 11 — Safety Layer",
  collaboration_contract: "Component 12 — Collaboration Contract",
  validation_record:      "Component 13 — Validation Record",
};

// ─── Validate (non-throwing — for list/info use) ──────────────────────────────

export function validateSDS(skill: ParsedSkill): SDSValidationResult {
  const missing: string[] = [];
  const warnings: string[] = [];

  for (const [key, label] of Object.entries(COMPONENT_LABELS)) {
    const componentKey = key as keyof ParsedSkill["components"];
    if (!skill.components[componentKey]) {
      missing.push(label);
    }
  }

  // Soft warnings (don't block activation but flag in output)
  if (skill.metadata.status === "deprecated") {
    warnings.push(
      `This skill is deprecated. Check the Validation Record for the recommended successor.`
    );
  }
  if (skill.metadata.status === "experimental") {
    warnings.push(
      `This skill is experimental. Validation results may be incomplete. Use in production with caution.`
    );
  }
  if (skill.validation_record_raw.includes("result: pending")) {
    warnings.push(
      `Validation Record contains pending test results. This skill has not been fully validated.`
    );
  }

  return {
    valid: missing.length === 0,
    skill_name: skill.metadata.skill_name,
    missing_components: missing,
    warnings,
  };
}

// ─── Enforce (throwing — for activate_skill use) ─────────────────────────────

export function enforceSDSCompliance(skill: ParsedSkill): void {
  const result = validateSDS(skill);
  if (!result.valid) {
    throw new SDSValidationError(skill.metadata.skill_name, result.missing_components);
  }
}
