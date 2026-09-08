import type { BivReport } from "../biv/types";
import type { EvaluationRun } from "../evaluation/types";
import type { SkillSecurityAudit } from "../security/types";

export type PromotionStage = "draft" | "experimental" | "stable" | "deprecated";

export type PromotionTrigger =
  | "evaluation_passed"
  | "biv_certified"
  | "admin_override"
  | "activation_threshold"
  | "deprecation_superseded";

export type DispatchTarget = "filesystem" | "database" | "web" | "cli" | "mcp";

export interface SkillPromotionCriteria {
  minBivScore: number;
  requireBivCertified: boolean;
  minPassToTheK: number;
  requireSecurityCertified: boolean;
  minActivationsForStable?: number;
}

export interface SkillPromotionEvent {
  eventId: string;
  skillSlug: string;
  fromStage: PromotionStage;
  toStage: PromotionStage;
  fromTier: number;
  toTier: number;
  trigger: PromotionTrigger;
  timestamp: string;
  evaluationRunId?: string;
  reason: string;
  targets: DispatchTarget[];
  status: "pending" | "dispatched" | "failed";
}

export interface PromotionDispatchResult {
  target: DispatchTarget;
  success: boolean;
  message?: string;
  latencyMs: number;
}

export interface PromotionResult {
  success: boolean;
  event: SkillPromotionEvent;
  dispatchResults: Record<DispatchTarget, PromotionDispatchResult>;
  promotedAt: string;
  error?: string;
}

export interface PromotionEvaluationContext {
  skillSlug: string;
  currentStage: PromotionStage;
  tier: number;
  targetStage: PromotionStage;
  targetTier?: number;
  trigger: PromotionTrigger;
  bivReport?: BivReport;
  evaluationRun?: EvaluationRun;
  securityAudit?: SkillSecurityAudit;
  activationCount?: number;
  reason?: string;
}
