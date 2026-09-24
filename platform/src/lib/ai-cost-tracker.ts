import "server-only";

import { prisma } from "@/lib/prisma";
import {
  estimateAiCallCostMicrousd,
  getModelPriceConfiguration,
  getMonthlyBudgetMicrousd,
  isAiCostTrackingEnabled,
  AiCostConfigurationError,
} from "@/lib/ai-cost-pricing";

export { estimateAiCallCostMicrousd, getModelPriceConfiguration, isAiCostTrackingEnabled } from "@/lib/ai-cost-pricing";

export type AiCallFeature =
  | "workflow_execution"
  | "workflow_design"
  | "autonomous_benchmark"
  | "continuous_validation"
  | "judgment_evaluation"
  | "unspecified";

export interface AiCallCostInput {
  userId?: string;
  feature: AiCallFeature;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheHit?: boolean;
  latencyMs: number;
}

export interface AiCostReservation extends AiCallCostInput {
  maximumOutputTokens: number;
}

export class AiCostBudgetExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiCostBudgetExceededError";
  }
}

function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/**
 * Reserves a configured maximum cost before dispatching a model call. The
 * advisory lock serializes checks for one model/month across server instances.
 * Returns null when enforcement is disabled.
 */
export async function reserveAiCostBudget(input: AiCostReservation): Promise<string | null> {
  if (process.env.AI_COST_ENFORCEMENT_ENABLED !== "true") return null;
  if (!isAiCostTrackingEnabled()) {
    throw new AiCostConfigurationError("AI_COST_TRACKING_ENABLED=true is required when AI_COST_ENFORCEMENT_ENABLED=true.");
  }

  const price = getModelPriceConfiguration(input.model);
  const monthlyBudget = getMonthlyBudgetMicrousd(input.model);
  if (!price || monthlyBudget === null) {
    throw new AiCostBudgetExceededError(`A price and monthly budget are required to enforce model '${input.model}'.`);
  }
  const reservedCost = estimateAiCallCostMicrousd({
    inputTokens: input.inputTokens,
    outputTokens: input.maximumOutputTokens,
    price,
  });
  const cycleStart = monthStart(new Date());
  return prisma.$transaction(async (transaction) => {
    // PostgreSQL is the only supported production datasource. This avoids a
    // read-before-write race without requiring a mutable global process lock.
    await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`ai-cost:${input.model}:${cycleStart.toISOString()}`}))`;
    const aggregate = await transaction.aiCallRecord.aggregate({
      where: {
        model: input.model,
        createdAt: { gte: cycleStart },
        status: { in: ["reserved", "completed", "indeterminate"] },
        costMicrousd: { not: null },
      },
      _sum: { costMicrousd: true },
    });
    const committedOrReserved = aggregate._sum.costMicrousd ?? 0n;
    if (committedOrReserved + reservedCost > monthlyBudget) {
      throw new AiCostBudgetExceededError(`The configured monthly budget for model '${input.model}' would be exceeded by this request.`);
    }
    const reservation = await transaction.aiCallRecord.create({
      data: {
        userId: input.userId ?? null,
        feature: input.feature,
        provider: input.provider,
        model: input.model,
        inputTokens: Number.isSafeInteger(input.inputTokens) && input.inputTokens > 0 ? input.inputTokens : 0,
        outputTokens: Number.isSafeInteger(input.maximumOutputTokens) && input.maximumOutputTokens > 0 ? input.maximumOutputTokens : 0,
        cacheHit: input.cacheHit ?? false,
        costMicrousd: reservedCost,
        pricingStatus: "reserved_maximum",
        status: "reserved",
        latencyMs: 0,
      },
    });
    return reservation.id;
  }, { isolationLevel: "Serializable" });
}

/** Settles a pre-call reservation to provider-reported, actual token usage. */
export async function completeAiCostReservation(reservationId: string, actual: AiCallCostInput): Promise<void> {
  const price = getModelPriceConfiguration(actual.model);
  const costMicrousd = price
    ? estimateAiCallCostMicrousd({ inputTokens: actual.inputTokens, outputTokens: actual.outputTokens, price })
    : null;
  const settled = await prisma.aiCallRecord.updateMany({
    where: { id: reservationId, status: "reserved" },
    data: {
      provider: actual.provider,
      model: actual.model,
      inputTokens: Number.isSafeInteger(actual.inputTokens) && actual.inputTokens > 0 ? actual.inputTokens : 0,
      outputTokens: Number.isSafeInteger(actual.outputTokens) && actual.outputTokens > 0 ? actual.outputTokens : 0,
      latencyMs: Number.isSafeInteger(actual.latencyMs) && actual.latencyMs > 0 ? actual.latencyMs : 0,
      costMicrousd,
      pricingStatus: costMicrousd === null ? "unpriced" : "priced",
      status: "completed",
    },
  });
  if (settled.count !== 1) throw new Error("AI cost reservation could not be settled.");
}

/** Keeps the maximum reservation when provider usage is unknown after dispatch. */
export async function markAiCostReservationIndeterminate(reservationId: string): Promise<void> {
  await prisma.aiCallRecord.updateMany({
    where: { id: reservationId, status: "reserved" },
    data: { status: "indeterminate" },
  });
}

/** Persists real completed-call usage; returns unpriced when no configured rate exists. */
export async function recordAiCall(input: AiCallCostInput): Promise<{ pricingStatus: "priced" | "unpriced"; costMicrousd: bigint | null }> {
  const price = getModelPriceConfiguration(input.model);
  const costMicrousd = price
    ? estimateAiCallCostMicrousd({ inputTokens: input.inputTokens, outputTokens: input.outputTokens, price })
    : null;
  const pricingStatus = costMicrousd === null ? "unpriced" : "priced";

  await prisma.aiCallRecord.create({
    data: {
      userId: input.userId ?? null,
      feature: input.feature,
      provider: input.provider,
      model: input.model,
      inputTokens: Number.isSafeInteger(input.inputTokens) && input.inputTokens > 0 ? input.inputTokens : 0,
      outputTokens: Number.isSafeInteger(input.outputTokens) && input.outputTokens > 0 ? input.outputTokens : 0,
      cacheHit: input.cacheHit ?? false,
      costMicrousd,
      pricingStatus,
      latencyMs: Number.isSafeInteger(input.latencyMs) && input.latencyMs > 0 ? input.latencyMs : 0,
    },
  });
  return { pricingStatus, costMicrousd };
}
