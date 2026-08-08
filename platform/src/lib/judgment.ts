/**
 * SkillOS Platform — Judgment Layer Evaluation Service
 *
 * Programmatic risk scoring service that evaluates agent execution outputs
 * against business objectives, regulatory compliance, and blast radius safety.
 */

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface JudgmentEvaluation {
  id: string;
  skillName: string;
  actionSummary: string;
  riskScore: number; // 0 - 100
  riskLevel: RiskLevel;
  requiresApproval: boolean;
  complianceVerdict: "PASS" | "WARNING" | "VIOLATION";
  rationale: string;
  timestamp: string;
  status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "AUTO_EXECUTED";
}

// Sample mock evaluation helper for simulation & dashboard view
export function evaluateAgentAction(
  skillName: string,
  actionSummary: string,
  proposedCodeOrPayload: string
): JudgmentEvaluation {
  let score = 15;
  let complianceVerdict: "PASS" | "WARNING" | "VIOLATION" = "PASS";
  let rationale = "Low impact operation. Safe for automatic execution.";

  const lowerContent = (actionSummary + proposedCodeOrPayload).toLowerCase();

  // Destructive operations check
  if (lowerContent.includes("drop table") || lowerContent.includes("delete from") || lowerContent.includes("rm -rf")) {
    score += 70;
    rationale = "Destructive file or database mutation detected.";
    complianceVerdict = "WARNING";
  }

  // PII / Data check
  if (lowerContent.includes("password") || lowerContent.includes("secret") || lowerContent.includes("token")) {
    score += 25;
    rationale += " Potential sensitive credential handling.";
  }

  // Production deployment check
  if (lowerContent.includes("deploy") || lowerContent.includes("prod") || lowerContent.includes("main branch")) {
    score += 30;
    rationale += " Production deployment trigger.";
  }

  const finalScore = Math.min(100, score);
  let riskLevel: RiskLevel = "LOW";

  if (finalScore > 85) riskLevel = "CRITICAL";
  else if (finalScore > 60) riskLevel = "HIGH";
  else if (finalScore > 25) riskLevel = "MEDIUM";

  const requiresApproval = riskLevel === "HIGH" || riskLevel === "CRITICAL";

  return {
    id: `eval_${Math.random().toString(36).substring(2, 9)}`,
    skillName,
    actionSummary,
    riskScore: finalScore,
    riskLevel,
    requiresApproval,
    complianceVerdict,
    rationale,
    timestamp: new Date().toISOString(),
    status: requiresApproval ? "PENDING_APPROVAL" : "AUTO_EXECUTED",
  };
}
