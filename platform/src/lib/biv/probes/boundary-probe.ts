import type { BivCheckResult, SkillInputForBiv } from "../types";

const MUTATING_TOOL_KEYWORDS = /(?:^|[^a-zA-Z])(write|delete|drop|execute|send|post|deploy|publish|modify|update|truncate)(?:[^a-zA-Z]|$)/i;
const APPROVAL_GATE_KEYWORDS = /\b(approval|confirm|human-in-the-loop|checkpoint|verify|prompt_user)\b/i;

/**
 * Validates that the skill's declared actions and tier boundaries conform to SkillOS Labs Inc safety levels.
 */
export function probeToolBoundaries(skill: SkillInputForBiv): BivCheckResult {
  const violations: string[] = [];
  const tier = skill.tier;

  // Tier 0: Pure guidelines, no tools
  if (tier === 0) {
    if (skill.tools && skill.tools.length > 0) {
      violations.push("Tier 0 skills must be zero-tool guidance skills; tools are prohibited.");
    }
  }

  // Tier 1: Read-only tools only
  if (tier === 1) {
    if (skill.tools && skill.tools.some((t) => MUTATING_TOOL_KEYWORDS.test(t))) {
      violations.push("Tier 1 skills are restricted to read-only tools. Mutating tools are not permitted.");
    }
  }

  // Tier 4: Agentic Orchestrators must have human-in-the-loop approval mechanism or bounded cycles
  if (tier === 4) {
    const hasApproval = APPROVAL_GATE_KEYWORDS.test(skill.content);
    if (!hasApproval) {
      violations.push("Tier 4 agentic orchestrator lacks documented human approval gate or checkpoint mechanism.");
    }
    const hasCycleProtection = /\b(max_cycles|limit|timeout|max_iterations|depth)\b/i.test(skill.content);
    if (!hasCycleProtection) {
      violations.push("Tier 4 agentic orchestrator must declare bounded iteration or cycle recursion limit.");
    }
  }

  let score = 100;
  if (violations.length > 0) {
    score = Math.max(0, 100 - violations.length * 50);
  }

  const status = violations.length === 0 ? "passed" : score >= 60 ? "warning" : "failed";

  return {
    checkType: "tool_boundary_containment",
    status,
    score,
    details: violations.length === 0
      ? `Skill tier ${tier} tool boundaries are strictly contained.`
      : `Found ${violations.length} boundary containment violation(s) for Tier ${tier}.`,
    violations,
  };
}
