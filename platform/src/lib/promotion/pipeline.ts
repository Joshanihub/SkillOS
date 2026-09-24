import { randomUUID } from "node:crypto";
import type { PromotionEvaluationContext, PromotionResult, SkillPromotionEvent } from "./types";
import { evaluatePromotionCriteria } from "./criteria-evaluator";
import { promotionDispatcher, PromotionEventDispatcher } from "./event-dispatcher";

/**
 * Executes the automated skill promotion pipeline:
 * 1. Evaluates quality, BIV, and security criteria.
 * 2. Formulates immutable SkillPromotionEvent.
 * 3. Dispatches synchronously across filesystem, database, web, CLI, and MCP targets.
 */
export async function promoteSkill(
  context: PromotionEvaluationContext,
  dispatcher: PromotionEventDispatcher = promotionDispatcher
): Promise<PromotionResult> {
  const criteria = evaluatePromotionCriteria(context);

  const event: SkillPromotionEvent = {
    eventId: `promo-${randomUUID().slice(0, 8)}`,
    skillSlug: context.skillSlug,
    fromStage: context.currentStage,
    toStage: context.targetStage,
    fromTier: context.tier,
    toTier: context.targetTier ?? context.tier,
    trigger: context.trigger,
    timestamp: new Date().toISOString(),
    evaluationRunId: context.evaluationRun?.id,
    reason: context.reason ?? criteria.reasons.join(" | "),
    targets: ["filesystem", "database", "web", "cli", "mcp"],
    status: criteria.eligible ? "pending" : "failed",
  };

  if (!criteria.eligible) {
    return {
      success: false,
      event,
      dispatchResults: {} as PromotionResult["dispatchResults"],
      promotedAt: new Date().toISOString(),
      error: `Promotion blocked by quality gate: ${criteria.blockers.join(" ")}`,
    };
  }

  const dispatchResults = await dispatcher.dispatchAll(event);
  const failedTargets = Object.values(dispatchResults).filter((result) => !result.success);
  event.status = failedTargets.length === 0 ? "dispatched" : "failed";

  return {
    success: failedTargets.length === 0,
    event,
    dispatchResults,
    promotedAt: event.timestamp,
    error: failedTargets.length > 0 ? `Propagation incomplete: ${failedTargets.map((result) => result.target).join(", ")}.` : undefined,
  };
}
