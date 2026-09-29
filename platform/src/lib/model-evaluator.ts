/**
 * SkillOS Labs Inc Platform — Model Evaluator & Pricing Engine
 *
 * Provides specs, token pricing, latency metrics, and routing rules
 * across major frontier and open LLM providers.
 */

export interface ModelSpec {
  id: string;
  name: string;
  provider: "Anthropic" | "OpenAI" | "Google" | "Mistral" | "DeepSeek" | "Meta";
  contextWindow: string; // e.g. "200k"
  inputPricePerM: number; // USD per 1M tokens
  outputPricePerM: number; // USD per 1M tokens
  latencyMs: number; // Average latency in ms
  recommendedTiers: number[]; // Tiers this model excels at (e.g. [0, 4])
  badge?: string;
  description: string;
}

export const AI_MODELS: ModelSpec[] = [
  // ── Anthropic ────────────────────────────────────────────────────────────
  {
    id: "claude-sonnet-5",
    name: "Claude Sonnet 5",
    provider: "Anthropic",
    contextWindow: "1M",
    inputPricePerM: 3.00,
    outputPricePerM: 15.00,
    latencyMs: 700,
    recommendedTiers: [0, 1, 2, 4],
    badge: "Balanced Default · 1M Context",
    description: "Primary SkillOS Labs Inc execution engine. Standard implementation, architecture, and complex debugging. Supports prompt caching and MCP tool integration."
  },
  {
    id: "claude-haiku-4-5-20251001",
    name: "Claude Haiku 4.5",
    provider: "Anthropic",
    contextWindow: "200k",
    inputPricePerM: 0.80,
    outputPricePerM: 4.00,
    latencyMs: 280,
    recommendedTiers: [1, 2, 3],
    badge: "Cost-Optimised Routing · 200K",
    description: "Default for classification, routing, tagging, bulk processing, and free-tier skill activations. Target cost < $0.002 per activation."
  },
  {
    id: "claude-opus-5-5",
    name: "Claude Opus 5.5",
    provider: "Anthropic",
    contextWindow: "1M",
    inputPricePerM: 15.00,
    outputPricePerM: 75.00,
    latencyMs: 1300,
    recommendedTiers: [0, 4],
    badge: "Deep Reasoning · Approval Required",
    description: "Reserved for novel architectural problems and deep multi-step reasoning. Requires explicit per-task approval per MID v12 P9."
  },
  // ── Google ───────────────────────────────────────────────────────────────
  {
    id: "gemini-3.8-flash",
    name: "Gemini 3.8 Flash",
    provider: "Google",
    contextWindow: "1M",
    inputPricePerM: 0.15,
    outputPricePerM: 0.60,
    latencyMs: 350,
    recommendedTiers: [1, 2, 3],
    badge: "Fast Failover · 1M Context",
    description: "Independent evaluation grader and fast failover tier. Ultra-low latency and high throughput for analytics and knowledge ingestion tasks."
  },
  // ── OpenAI ───────────────────────────────────────────────────────────────
  {
    id: "gpt-5.4",
    name: "GPT-5.4",
    provider: "OpenAI",
    contextWindow: "128k",
    inputPricePerM: 5.00,
    outputPricePerM: 15.00,
    latencyMs: 800,
    recommendedTiers: [1, 2],
    badge: "Independent Evaluation Grader",
    description: "Used exclusively as an independent cross-provider evaluation grader. Separate budget from primary providers per MID v12 P9."
  },
  // ── Mistral ──────────────────────────────────────────────────────────────
  {
    id: "mistral-large-3",
    name: "Mistral Large 3",
    provider: "Mistral",
    contextWindow: "128k",
    inputPricePerM: 2.00,
    outputPricePerM: 6.00,
    latencyMs: 650,
    recommendedTiers: [0, 2, 3],
    badge: "EU Sovereign · GDPR Compliant",
    description: "European sovereign AI for GDPR-regulated workloads and data residency requirements. Open-weights lineage with strong code and multilingual capability."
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
