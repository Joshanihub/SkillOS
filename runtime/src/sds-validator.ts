/**
 * SkillOS Labs Inc MCP Runtime — SDS Validator
 *
 * Validates a parsed skill against the 13-component Skill Definition Standard.
 * The runtime enforces this at activation time — not just at PR review time.
 * A skill with missing components cannot be activated.
 *
 * Spec-driven: component labels and warn-only rules are derived from
 * sds-spec-generated.ts (generated from sds/spec/1.0/sds-1.0.json).
 * Rule evaluation is delegated to the pluggable SDSRuleEngine.
 */

import { ParsedSkill, SDSValidationError, SDSValidationResult } from "./types.js";
import { COMPONENT_LABELS, SDS_METADATA_LABEL } from "./sds-spec-generated.js";
import {
  evaluateSDSRules,
  evaluateSDSRulesAsync,
  SDSRuleEngine,
  defaultRuleEngine,
  type SDSRuleFinding,
  type RuleDefinition,
  type RuleEvaluationContext,
  type RuleEvaluatorFn,
  type SandboxResourceLimits,
  type SandboxedScriptOptions,
} from "./sds-rule-engine.js";

// Re-export constants, engine, and types
export {
  COMPONENT_LABELS,
  SDS_METADATA_LABEL,
  evaluateSDSRules,
  evaluateSDSRulesAsync,
  SDSRuleEngine,
  defaultRuleEngine,
  type SDSRuleFinding,
  type RuleDefinition,
  type RuleEvaluationContext,
  type RuleEvaluatorFn,
  type SandboxResourceLimits,
  type SandboxedScriptOptions,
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
