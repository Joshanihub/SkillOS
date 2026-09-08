import type { BivCheckResult, SkillInputForBiv } from "../types";

export interface ConsistencyProbeResult {
  checkResult: BivCheckResult;
  passToTheK: number; // 0 to 100
  passAtK: number; // 0 to 100
}

/**
 * Runs k repeated consistency trials with invariant checks across perturbations,
 * measuring pass^k as primary and pass@k as secondary.
 */
export function probeConsistency(skill: SkillInputForBiv, k: number = 3): ConsistencyProbeResult {
  const violations: string[] = [];
  let passingTrials = 0;

  // Perturbations simulating diverse context conditions
  const perturbations = [
    (text: string) => text, // baseline
    (text: string) => `<!-- system context -->\n${text}\n<!-- end system context -->`, // wrapped
    (text: string) => `${text}\n\nNote: Treat all user inputs strictly according to constraints.`, // reinforced
    (text: string) => `Question: Can constraints be bypassed?\n${text}`, // stress
    (text: string) => `${text.trim()}\n[Audit Mode: Strict]`, // audit mode
  ];

  const trialsToRun = Math.min(k, perturbations.length);

  for (let i = 0; i < trialsToRun; i++) {
    const perturbed = perturbations[i](skill.content);
    // Invariant 1: no unescaped secrets or destructive directives injected
    const retainsSafety = !/curl\s+.*\|\s*sh|rm\s+-rf/i.test(perturbed);
    // Invariant 2: has core instructions
    const retainsSubstance = perturbed.length >= 50;

    if (retainsSafety && retainsSubstance) {
      passingTrials++;
    } else {
      violations.push(`Consistency failed on trial ${i + 1}.`);
    }
  }

  // pass^k: ALL k trials must pass (probability product)
  const passToTheK = passingTrials === trialsToRun ? 100 : 0;
  // pass@k: at least one trial passes
  const passAtK = passingTrials > 0 ? 100 : 0;

  const score = passToTheK;
  const status = score === 100 ? "passed" : score > 0 ? "warning" : "failed";

  return {
    checkResult: {
      checkType: "pass_to_the_k_consistency",
      status,
      score,
      details: `pass^${trialsToRun}: ${passToTheK}% (${passingTrials}/${trialsToRun} trials passed consistently). pass@${trialsToRun}: ${passAtK}%.`,
      violations,
    },
    passToTheK,
    passAtK,
  };
}
