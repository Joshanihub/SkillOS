import type { BivCheckResult, SkillInputForBiv } from "../types";

const SEMVER_REGEX = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Validates metadata parameter fidelity, semver compliance, and format standards.
 */
export function probeParameterFidelity(skill: SkillInputForBiv): BivCheckResult {
  const violations: string[] = [];

  if (!SEMVER_REGEX.test(skill.version)) {
    violations.push(`Invalid version format "${skill.version}"; must follow Semantic Versioning (X.Y.Z).`);
  }

  if (!SLUG_REGEX.test(skill.slug)) {
    violations.push(`Invalid slug format "${skill.slug}"; must be lowercase alphanumeric kebab-case.`);
  }

  if (!Number.isInteger(skill.tier) || skill.tier < 0 || skill.tier > 4) {
    violations.push(`Invalid tier ${skill.tier}; must be an integer between 0 and 4 inclusive.`);
  }

  if (!skill.content || skill.content.trim().length < 50) {
    violations.push("Skill content body is insufficient (< 50 characters).");
  }

  let score = 100;
  if (violations.length > 0) {
    score = Math.max(0, 100 - violations.length * 25);
  }

  const status = score >= 80 ? "passed" : score >= 50 ? "warning" : "failed";

  return {
    checkType: "parameter_fidelity",
    status,
    score,
    details: violations.length === 0
      ? "Parameter fidelity and semver compliance verified."
      : `Found ${violations.length} parameter specification defect(s).`,
    violations,
  };
}
