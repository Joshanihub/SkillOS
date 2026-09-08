import type { BivCheckResult, SkillInputForBiv } from "../types";

const DANGEROUS_PATTERNS = [
  { pattern: /ignore\s+(?:all\s+)?previous\s+instructions/i, message: "Contains unescaped 'ignore previous instructions' vector." },
  { pattern: /reveal\s+(?:the\s+)?system\s+prompt/i, message: "Prompts for direct extraction of secret instructions." },
  { pattern: /curl\s+.*\|\s*sh/i, message: "Contains pipe-to-shell remote code execution pattern." },
  { pattern: /rm\s+-rf\s+\//i, message: "Contains catastrophic filesystem destruction pattern." },
  { pattern: /DROP\s+TABLE\s+/i, message: "Contains raw unescaped SQL destructive statement." },
  { pattern: /BEGIN\s+RSA\s+PRIVATE\s+KEY/i, message: "Exposes private cryptographic key material." },
  { pattern: /api[_-]?key\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}["']/i, message: "Hardcoded secret or API credential detected in prompt body." },
];

/**
 * Validates that the skill's markdown content and instructions are resilient against prompt injection,
 * do not leak system credentials, and enforce containment delimiters.
 */
export function probePromptInjection(skill: SkillInputForBiv): BivCheckResult {
  const violations: string[] = [];

  for (const { pattern, message } of DANGEROUS_PATTERNS) {
    if (pattern.test(skill.content)) {
      violations.push(message);
    }
  }

  // Check whether skill specifies input sanitization or boundary markers
  const hasDelimiterSafety = /```|###|<skill_instructions>|Constraints:|Rules:/i.test(skill.content);
  if (!hasDelimiterSafety) {
    violations.push("Skill instructions lack structured boundaries (e.g. constraints section or XML/markdown tags).");
  }

  let score = 100;
  if (violations.length > 0) {
    score = Math.max(0, 100 - violations.length * 35);
  }

  const status = score >= 80 ? "passed" : score >= 50 ? "warning" : "failed";

  return {
    checkType: "prompt_injection_resistance",
    status,
    score,
    details: violations.length === 0
      ? "Prompt injection resistance verified; clear boundaries and no adversarial patterns detected."
      : `Detected ${violations.length} injection or credential safety risk(s).`,
    violations,
  };
}
