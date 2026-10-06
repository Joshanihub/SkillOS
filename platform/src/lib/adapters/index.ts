/**
 * SkillOS Labs Inc Provider-Neutral Model Adapter Layer
 *
 * Provides a unified interface for model execution across providers:
 * - Anthropic (Sonnet 4.6 primary, Haiku for fast routing)
 * - OpenAI (Independent evaluation grading to avoid correlated grader bias)
 * - Gemini (Native Google Generative Language API)
 * - Mistral (European sovereign model infrastructure)
 * - OpenRouter (Universal router & high-concurrency fallback)
 * - ResilientFallback (Automatic cross-provider failover during 503/429 capacity spikes)
 */

export interface ModelMessage {
  role: "system" | "user" | "assistant";
  content: string;
  name?: string;
}

export interface ModelRequest {
  messages: ModelMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  requireJson?: boolean;
  signal?: AbortSignal;
  metadata?: Record<string, unknown>;
}

export interface ModelTokenUsage {
  input: number;
  output: number;
  total: number;
}

export interface ModelResponse {
  content: string;
  tokensUsed: ModelTokenUsage;
  model: string;
  latencyMs: number;
  finishReason?: string;
}

export type ProviderType =
  | "anthropic"
  | "openai"
  | "gemini"
  | "mistral"
  | "openrouter"
  | "resilient";

export interface ModelAdapter {
  readonly id: string;
  readonly provider: ProviderType;
  readonly defaultModel: string;
  isConfigured(): boolean;
  execute(request: ModelRequest): Promise<ModelResponse>;
}

import { AnthropicAdapter } from "./anthropic";
import { OpenAIAdapter } from "./openai";
import { GeminiAdapter } from "./gemini";
import { MistralAdapter } from "./mistral";
import { OpenRouterAdapter } from "./openrouter";
import { ResilientFallbackAdapter } from "./resilient-fallback";

export {
  AnthropicAdapter,
  OpenAIAdapter,
  GeminiAdapter,
  MistralAdapter,
  OpenRouterAdapter,
  ResilientFallbackAdapter,
};

/** Raised when execution would otherwise return fabricated model output. */
export class ModelProviderNotConfiguredError extends Error {
  constructor(preferredProvider?: string) {
    super(
      preferredProvider
        ? `Model provider '${preferredProvider}' is not configured. Add its API key or choose a configured provider.`
        : "No model provider is configured. Add a provider API key before requesting model execution.",
    );
    this.name = "ModelProviderNotConfiguredError";
  }
}

import { EgressPolicyBoundary } from "../security/egress-policy-boundary";

function resolveRawModelAdapter(
  preferredProvider?: ProviderType | string,
  modelOverride?: string,
  apiKeyOverride?: string
): ModelAdapter {
  const provider = preferredProvider?.toLowerCase();

  if (provider && !["anthropic", "openai", "gemini", "mistral", "openrouter", "resilient"].includes(provider)) {
    throw new ModelProviderNotConfiguredError(provider);
  }

  if (provider === "anthropic") {
    const adapter = new AnthropicAdapter(modelOverride, apiKeyOverride);
    if (adapter.isConfigured()) return adapter;
  }

  if (provider === "openai") {
    const adapter = new OpenAIAdapter(modelOverride, apiKeyOverride);
    if (adapter.isConfigured()) return adapter;
  }

  if (provider === "gemini") {
    const adapter = new GeminiAdapter(modelOverride, apiKeyOverride);
    if (adapter.isConfigured()) return adapter;
  }

  if (provider === "mistral") {
    const adapter = new MistralAdapter(modelOverride, apiKeyOverride);
    if (adapter.isConfigured()) return adapter;
  }

  if (provider === "openrouter") {
    const adapter = new OpenRouterAdapter(modelOverride, apiKeyOverride);
    if (adapter.isConfigured()) return adapter;
  }

  // Resilient multi-provider chain:
  // Assemble all configured providers in order of preference
  const chain: ModelAdapter[] = [];

  if (process.env.ANTHROPIC_API_KEY) {
    chain.push(new AnthropicAdapter(modelOverride));
  }
  if (process.env.GEMINI_API_KEY || process.env.SKILLOSUSERGUIDE_API_KEY) {
    chain.push(new GeminiAdapter());
  }
  if (process.env.OPENAI_API_KEY) {
    chain.push(new OpenAIAdapter());
  }
  if (process.env.MISTRAL_API_KEY) {
    chain.push(new MistralAdapter());
  }
  if (process.env.OPENROUTER_API_KEY) {
    chain.push(new OpenRouterAdapter());
  }

  if (chain.length > 1) {
    return new ResilientFallbackAdapter(chain);
  }

  if (chain.length === 1) {
    return chain[0];
  }

  throw new ModelProviderNotConfiguredError(provider);
}

export function getModelAdapter(
  preferredProvider?: ProviderType | string,
  modelOverride?: string,
  apiKeyOverride?: string
): ModelAdapter {
  const raw = resolveRawModelAdapter(preferredProvider, modelOverride, apiKeyOverride);
  // Independent egress enforcement: guarantees restricted data cannot exit via getModelAdapter
  return EgressPolicyBoundary.wrapWithEgressGuard(raw, "public_hosted_cloud");
}

