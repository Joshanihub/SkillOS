/**
 * SkillOS Labs Inc Evaluation System — Data Schemas & Types
 * Per SkillOS Labs Inc Constitution Part H (Evaluation System)
 *
 * Primary metric: pass^k (all k trials succeed)
 * Secondary metric: pass@k (at least one trial succeeds)
 */

export type CaseCategory =
  | "happy_path"
  | "ambiguous"
  | "edge_case"
  | "incomplete"
  | "adversarial"
  | "out_of_scope"
  | "regression";

export type GraderType = "code" | "model" | "human";

export type EvaluationVerdict = "pass" | "fail" | "inconclusive";

export interface EvaluationCase {
  id: string;
  skillId: string;
  skillVersion: string;
  category: CaseCategory;
  input: string;
  environment?: Record<string, unknown>;
  expectedProps?: string[];
  forbiddenProps?: string[];
  grader: GraderType;
  thresholdScore?: number; // Minimum score (0-100) for a pass, default: 80
}

export interface EvaluationTrial {
  id: string;
  caseId: string;
  skillVersion: string;
  model: string; // Exact model ID (e.g., "claude-sonnet-4-6", "gpt-4o")
  configuration: Record<string, unknown>;
  toolCalls: Record<string, unknown>[];
  output: string; // Raw output — immutable after recording
  durationMs: number;
  tokensUsed: number;
  error?: string;
  timestamp: string;
}

export interface TrialVerdict {
  trialId: string;
  caseId: string;
  verdict: EvaluationVerdict;
  score: number; // 0 to 100
  rationale: string;
  graderType: GraderType;
  graderModel?: string;
  evaluatedAt: string;
}

export interface EvaluationRun {
  id: string;
  skillId: string;
  skillVersion: string;
  status: "running" | "complete" | "interrupted" | "failed";
  finalVerdict: EvaluationVerdict;
  /** Primary metric: Percentage of test cases where ALL k trials passed (pass^k) */
  passToTheK: number;
  /** Secondary metric: Percentage of test cases where AT LEAST ONE trial passed (pass@k) */
  passAtK: number;
  kValue: number; // Minimum 3
  totalCases: number;
  casesPassingAllK: number;
  casesPassingAtLeastOne: number;
  trials: EvaluationTrial[];
  verdicts: TrialVerdict[];
  startedAt: string;
  completedAt?: string;
  interruptedAt?: string;
  interruptReason?: string;
}
