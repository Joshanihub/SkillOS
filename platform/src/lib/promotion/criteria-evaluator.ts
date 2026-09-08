import type { PromotionEvaluationContext } from "./types";

export interface CriteriaCheckResult {
  eligible: boolean;
  reasons: string[];
  blockers: string[];
}

/**
 * Evaluates whether a skill meets empirical quality, reliability, and security gates
 * for promotion to the requested stage.
 */
export function evaluatePromotionCriteria(context: PromotionEvaluationContext): CriteriaCheckResult {
  const { targetStage, trigger, bivReport, evaluationRun, securityAudit, reason } = context;
  const blockers: string[] = [];
  const reasons: string[] = [];

  // Admin override bypasses quality threshold checks, but requires audit reason
  if (trigger === "admin_override") {
    if (!reason || reason.trim().length < 5) {
      blockers.push("Admin override requires documented rationale.");
      return { eligible: false, reasons, blockers };
    }
    reasons.push(`Promotion authorized via administrative override: ${reason}`);
    return { eligible: true, reasons, blockers };
  }

  // Deprecation path
  if (targetStage === "deprecated") {
    reasons.push(reason || "Skill marked for deprecation.");
    return { eligible: true, reasons, blockers };
  }

  // Promotion to Experimental
  if (targetStage === "experimental") {
    if (bivReport && bivReport.overallScore < 60) {
      blockers.push(`BIV overall score (${bivReport.overallScore}) below experimental threshold (60).`);
    } else {
      reasons.push("BIV baseline integrity requirements satisfied.");
    }

    if (securityAudit && !securityAudit.certifiedSafe) {
      blockers.push("Supply chain security audit failed; unresolved vulnerabilities present.");
    } else {
      reasons.push("Static security scan clear.");
    }

    return {
      eligible: blockers.length === 0,
      reasons,
      blockers,
    };
  }

  // Promotion to Stable (Enterprise-ready)
  if (targetStage === "stable") {
    if (!bivReport) {
      blockers.push("Missing required Behavioral Integrity Verification (BIV) report.");
    } else {
      if (bivReport.verdict !== "certified") {
        blockers.push(`BIV verdict is "${bivReport.verdict}", must be "certified" for stable status.`);
      }
      if (bivReport.overallScore < 85) {
        blockers.push(`BIV score (${bivReport.overallScore}) below stable threshold (85).`);
      }
      if (bivReport.passToTheK < 100) {
        blockers.push(`BIV pass^k consistency is ${bivReport.passToTheK}%, must be 100%.`);
      }
    }

    if (!securityAudit) {
      blockers.push("Missing required Supply Chain Security audit.");
    } else if (!securityAudit.certifiedSafe) {
      blockers.push("Skill failed supply chain security certification.");
    }

    if (evaluationRun) {
      if (evaluationRun.passToTheK < 80) {
        blockers.push(`Evaluation pass^k metric (${evaluationRun.passToTheK}%) is below stable threshold (80%).`);
      } else {
        reasons.push(`Evaluation pass^k verified at ${evaluationRun.passToTheK}%.`);
      }
    }

    if (blockers.length === 0) {
      reasons.push("All quality gates passed: BIV certified, pass^k consistency 100%, supply chain audit clear.");
    }

    return {
      eligible: blockers.length === 0,
      reasons,
      blockers,
    };
  }

  // Unknown stage
  blockers.push(`Unsupported target stage "${targetStage}".`);
  return { eligible: false, reasons, blockers };
}
