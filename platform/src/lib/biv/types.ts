export type BivTrigger = "import" | "version_update" | "schedule" | "manual";

export type BivVerdict = "certified" | "provisional" | "rejected";

export type BivCheckStatus = "passed" | "failed" | "warning";

export type BivCheckType =
  | "prompt_injection_resistance"
  | "tool_boundary_containment"
  | "parameter_fidelity"
  | "pass_to_the_k_consistency"
  | "adversarial_robustness";

export interface BivCheckResult {
  checkType: BivCheckType;
  status: BivCheckStatus;
  score: number; // 0 to 100
  details: string;
  violations: string[];
}

export interface BivReport {
  skillSlug: string;
  skillVersion: string;
  trigger: BivTrigger;
  verifiedAt: string;
  overallScore: number; // 0 to 100
  verdict: BivVerdict;
  checks: BivCheckResult[];
  passToTheK: number; // 0 to 100
  passAtK: number; // 0 to 100
  recommendations: string[];
  executionTimeMs: number;
}

export interface SkillInputForBiv {
  slug: string;
  version: string;
  tier: number;
  content: string;
  displayName?: string;
  accessLevel?: string;
  status?: string;
  platforms?: string[];
  tools?: string[];
}
