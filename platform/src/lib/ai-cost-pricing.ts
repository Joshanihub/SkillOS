export interface ModelPriceConfiguration {
  inputMicrousdPerMillionTokens: bigint;
  outputMicrousdPerMillionTokens: bigint;
}

export class AiCostConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiCostConfigurationError";
  }
}

const MICRO_USD_PER_USD = 1_000_000n;
const ONE_MILLION_TOKENS = 1_000_000n;

function modelEnvironmentSegment(model: string): string {
  return model.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function parseUsdToMicrousd(rawUsd: string | undefined, envKey: string): bigint {
  if (!rawUsd || !/^\d+(?:\.\d{1,6})?$/.test(rawUsd)) {
    throw new AiCostConfigurationError(`${envKey} must be a non-negative USD amount with at most six decimal places.`);
  }
  const [wholePart, decimalPart = ""] = rawUsd.split(".");
  const normalizedDecimals = `${decimalPart}000000`.slice(0, 6);
  return BigInt(wholePart) * MICRO_USD_PER_USD + BigInt(normalizedDecimals);
}

function ceilDiv(dividend: bigint, divisor: bigint): bigint {
  return (dividend + divisor - 1n) / divisor;
}

function positiveInteger(value: number): number {
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

export function isAiCostTrackingEnabled(): boolean {
  return process.env.AI_COST_TRACKING_ENABLED === "true";
}

/** Reads an operator-set price; absence is represented as unpriced, never zero. */
export function getModelPriceConfiguration(model: string): ModelPriceConfiguration | null {
  const segment = modelEnvironmentSegment(model);
  if (!segment) return null;
  const inputKey = `AI_COST_${segment}_INPUT_USD_PER_MILLION`;
  const outputKey = `AI_COST_${segment}_OUTPUT_USD_PER_MILLION`;
  const inputRaw = process.env[inputKey];
  const outputRaw = process.env[outputKey];
  if (!inputRaw && !outputRaw) return null;
  if (!inputRaw || !outputRaw) {
    throw new AiCostConfigurationError(`${inputKey} and ${outputKey} must be configured together.`);
  }
  return {
    inputMicrousdPerMillionTokens: parseUsdToMicrousd(inputRaw, inputKey),
    outputMicrousdPerMillionTokens: parseUsdToMicrousd(outputRaw, outputKey),
  };
}

/** Calculates a conservative, integer micro-USD estimate from provider token counts. */
export function estimateAiCallCostMicrousd(input: {
  inputTokens: number;
  outputTokens: number;
  price: ModelPriceConfiguration;
}): bigint {
  const inputCost = ceilDiv(BigInt(positiveInteger(input.inputTokens)) * input.price.inputMicrousdPerMillionTokens, ONE_MILLION_TOKENS);
  const outputCost = ceilDiv(BigInt(positiveInteger(input.outputTokens)) * input.price.outputMicrousdPerMillionTokens, ONE_MILLION_TOKENS);
  return inputCost + outputCost;
}

export function getMonthlyBudgetMicrousd(model: string): bigint | null {
  const segment = modelEnvironmentSegment(model);
  if (!segment) return null;
  const budgetKey = `AI_COST_${segment}_MONTHLY_BUDGET_USD`;
  const rawBudget = process.env[budgetKey];
  return rawBudget ? parseUsdToMicrousd(rawBudget, budgetKey) : null;
}
