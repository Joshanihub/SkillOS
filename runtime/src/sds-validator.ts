/**
 * SkillOS Labs Inc MCP Runtime — SDS Validator
 *
 * Validates a parsed skill against the 13-component Skill Definition Standard.
 * The runtime enforces this at activation time — not just at PR review time.
 * A skill with missing components cannot be activated.
 *
 * Spec-driven: component labels and warn-only rules are derived from
 * sds-spec-generated.ts (generated from sds/spec/1.0/sds-1.0.json).
 */

import { ParsedSkill, SDSValidationError, SDSValidationResult } from "./types.js";
import { COMPONENT_LABELS, WARN_RULES, SDS_COMPONENT_HEADERS } from "./sds-spec-generated.js";

// Re-export for callers who need canonical labels
export { COMPONENT_LABELS };

// ─── Rule Evaluation Finding (D5: report-only warn rules) ───────────────────

export interface SDSRuleFinding {
  ruleId: string;
  componentKey: string;
  componentLabel: string;
  severity: "error" | "warn" | "info";
  message: string;
  actualCount?: number;
  expectedCount?: number;
}

// ─── Section Extractor (internal helper for rule evaluation) ────────────────

function extractSection(content: string, rx: RegExp): string {
  const match = content.match(rx);
  if (!match || match.index === undefined) return "";
  const start = match.index;
  const rest = content.slice(start + match[0].length);
  const nextHeading = rest.search(/^## /m);
  if (nextHeading === -1) return content.slice(start);
  return content.slice(start, start + match[0].length + nextHeading);
}

/**
 * Evaluates declared spec rules (e.g. min_items in Component 7 and Component 13).
 * In SDS 1.0 (D5), these are report-only and never block skill activation.
 */
export function evaluateSDSRules(rawContent: string): SDSRuleFinding[] {
  const findings: SDSRuleFinding[] = [];

  for (const rule of WARN_RULES) {
    const rx = SDS_COMPONENT_HEADERS[rule.componentKey as keyof typeof SDS_COMPONENT_HEADERS];
    if (!rx) continue;
    const section = extractSection(rawContent, rx);
    if (!section) continue;

    if (rule.type === "min_items" && rule.marker && typeof rule.count === "number") {
      const escapedMarker = rule.marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const markerRx = new RegExp(escapedMarker, "g");
      const matches = section.match(markerRx);
      const count = matches ? matches.length : 0;

      if (count < rule.count) {
        findings.push({
          ruleId: rule.ruleId,
          componentKey: rule.componentKey,
          componentLabel: rule.componentLabel,
          severity: "warn",
          message: `${rule.description} (found ${count}, expected at least ${rule.count})`,
          actualCount: count,
          expectedCount: rule.count,
        });
      }
    }
  }

  return findings;
}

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
