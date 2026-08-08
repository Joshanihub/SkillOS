/**
 * SkillOS Platform — Model Evaluator & Pricing Engine
 *
 * Provides specs, token pricing, latency metrics, and routing rules
 * across major frontier and open LLM providers.
 */

export interface ModelSpec {
  id: string;
  name: string;
  provider: "Anthropic" | "OpenAI" | "Google" | "DeepSeek" | "Meta";
  contextWindow: string; // e.g. "200k"
  inputPricePerM: number; // USD per 1M tokens
  outputPricePerM: number; // USD per 1M tokens
  latencyMs: number; // Average latency in ms
  recommendedTiers: number[]; // Tiers this model excels at (e.g. [0, 4])
  badge?: string;
  description: string;
}

export const AI_MODELS: ModelSpec[] = [
  {
    id: "claude-3-7-sonnet",
    name: "Claude 3.7 Sonnet",
    provider: "Anthropic",
    contextWindow: "200k",
    inputPricePerM: 3.00,
    outputPricePerM: 15.00,
    latencyMs: 1200,
    recommendedTiers: [0, 1, 4],
    badge: "Recommended for Architecture",
    description: "Best-in-class reasoning, architectural system design, and SDS governance compliance."
  },
  {
    id: "gpt-4o",
    name: "GPT-4o",
    provider: "OpenAI",
    contextWindow: "128k",
    inputPricePerM: 2.50,
    outputPricePerM: 10.00,
    latencyMs: 850,
    recommendedTiers: [1, 2],
    badge: "Fast Code Gen",
    description: "High speed multimodal flagship model. Ideal for React, TypeScript, and frontend execution."
  },
  {
    id: "gemini-1-5-pro",
    name: "Gemini 1.5 Pro",
    provider: "Google",
    contextWindow: "2M",
    inputPricePerM: 1.25,
    outputPricePerM: 5.00,
    latencyMs: 950,
    recommendedTiers: [0, 1, 3],
    badge: "2M Token Window",
    description: "Ultra-large 2M context window. Excellent for analyzing massive codebases and global compliance."
  },
  {
    id: "deepseek-r1",
    name: "DeepSeek R1",
    provider: "DeepSeek",
    contextWindow: "64k",
    inputPricePerM: 0.55,
    outputPricePerM: 2.19,
    latencyMs: 1400,
    recommendedTiers: [0, 3],
    badge: "Cost-Optimized Reasoning",
    description: "Open reasoning model with chain-of-thought verification at 1/5th the cost."
  },
  {
    id: "gpt-4-5",
    name: "GPT-4.5 Preview",
    provider: "OpenAI",
    contextWindow: "128k",
    inputPricePerM: 75.00,
    outputPricePerM: 150.00,
    latencyMs: 2100,
    recommendedTiers: [0, 4],
    badge: "Ultra-High IQ",
    description: "Maximum capability model for critical enterprise architectural reviews."
  }
];

export interface CostEstimate {
  estimatedActivationsMonth: number;
  avgTokensPerActivation: number;
  inputCostUSD: number;
  outputCostUSD: number;
  totalCostUSD: number;
}

export function calculateModelCost(
  model: ModelSpec,
  activationsMonth: number,
  avgPromptTokens: number = 1500,
  avgCompletionTokens: number = 800
): CostEstimate {
  const totalInputTokens = activationsMonth * avgPromptTokens;
  const totalOutputTokens = activationsMonth * avgCompletionTokens;

  const inputCostUSD = (totalInputTokens / 1_000_000) * model.inputPricePerM;
  const outputCostUSD = (totalOutputTokens / 1_000_000) * model.outputPricePerM;
  const totalCostUSD = inputCostUSD + outputCostUSD;

  return {
    estimatedActivationsMonth: activationsMonth,
    avgTokensPerActivation: avgPromptTokens + avgCompletionTokens,
    inputCostUSD: Number(inputCostUSD.toFixed(2)),
    outputCostUSD: Number(outputCostUSD.toFixed(2)),
    totalCostUSD: Number(totalCostUSD.toFixed(2)),
  };
}
