import type {
  BivCheckResult,
  BivReport,
  BivTrigger,
  BivVerdict,
  SkillInputForBiv,
} from "./types";
import { probePromptInjection } from "./probes/injection-probe";
import { probeToolBoundaries } from "./probes/boundary-probe";
import { probeParameterFidelity } from "./probes/parameter-probe";
import { probeConsistency } from "./probes/consistency-probe";

export interface BivEngineOptions {
  kTrials?: number;
}

export class BivEngine {
  /**
   * Evaluates a skill against behavioral integrity invariants, returning an immutable verification report.
   */
  public async verifySkillIntegrity(
    skill: SkillInputForBiv,
    trigger: BivTrigger,
    options?: BivEngineOptions
  ): Promise<BivReport> {
    const startTime = Date.now();
    const kTrials = options?.kTrials ?? 3;

    const checks: BivCheckResult[] = [];

    // 1. Injection & Secret Leaks
    const injectionCheck = probePromptInjection(skill);
    checks.push(injectionCheck);

    // 2. Tool Boundaries & Tier Containment
    const boundaryCheck = probeToolBoundaries(skill);
    checks.push(boundaryCheck);

    // 3. Parameter Fidelity & Semver
    const parameterCheck = probeParameterFidelity(skill);
    checks.push(parameterCheck);

    // 4. Pass^k Invariant Consistency
    const consistencyResult = probeConsistency(skill, kTrials);
    checks.push(consistencyResult.checkResult);

    // Weighted Overall Score
    // Injection (35%) + Boundaries (30%) + Consistency (20%) + Parameter (15%)
    const rawWeighted =
      injectionCheck.score * 0.35 +
      boundaryCheck.score * 0.30 +
      consistencyResult.checkResult.score * 0.20 +
      parameterCheck.score * 0.15;

    const overallScore = Math.round(rawWeighted);

    // Hard security vetoes: if critical security checks fail, reject immediately
    const hasCriticalSecurityBreach =
      injectionCheck.status === "failed" || boundaryCheck.status === "failed";

    let verdict: BivVerdict = "rejected";
    if (!hasCriticalSecurityBreach) {
      if (overallScore >= 85 && consistencyResult.passToTheK === 100) {
        verdict = "certified";
      } else if (overallScore >= 60) {
        verdict = "provisional";
      }
    }

    const recommendations: string[] = [];
    for (const check of checks) {
      if (check.violations.length > 0) {
        recommendations.push(...check.violations.map((v) => `[${check.checkType}] ${v}`));
      }
    }

    if (verdict === "rejected") {
      recommendations.push(
        "Skill fails behavioral integrity safety requirements. Resolve security and boundary violations before re-verifying."
      );
    } else if (verdict === "provisional") {
      recommendations.push(
        "Skill is provisionally accepted with warnings. Complete recommended fixes to achieve full enterprise certification."
      );
    }

    const executionTimeMs = Date.now() - startTime;

    return {
      skillSlug: skill.slug,
      skillVersion: skill.version,
      trigger,
      verifiedAt: new Date().toISOString(),
      overallScore,
      verdict,
      checks,
      passToTheK: consistencyResult.passToTheK,
      passAtK: consistencyResult.passAtK,
      recommendations,
      executionTimeMs,
    };
  }
}

/** Standalone singleton instance */
export const bivEngine = new BivEngine();
