/**
 * SkillOS Provider-Neutral Model Adapter Layer
 *
 * Provides a unified interface for model execution across providers:
 * - Anthropic (Sonnet 4.6 primary, Haiku for fast routing)
 * - OpenAI (Independent evaluation grading to avoid correlated grader bias)
 * - Gemini (Native Google Generative Language API)
 * - Mistral (European sovereign model infrastructure)
 * - OpenRouter (Universal router & high-concurrency fallback)
 * - ResilientFallback (Automatic cross-provider failover during 503/429 capacity spikes)
 * - Mock (Zero-cost local development & automated test suites)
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
  | "resilient"
  | "mock";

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
import { MockAdapter } from "./mock";

export {
  AnthropicAdapter,
  OpenAIAdapter,
  GeminiAdapter,
  MistralAdapter,
  OpenRouterAdapter,
  ResilientFallbackAdapter,
  MockAdapter,
};

export function getModelAdapter(
  preferredProvider?: ProviderType | string,
  modelOverride?: string,
  apiKeyOverride?: string
): ModelAdapter {
  const provider = preferredProvider?.toLowerCase();

  if (provider === "mock") {
    return new MockAdapter(modelOverride);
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
  if (process.env.GEMINI_API_KEY) {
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

  // Default fallback to mock adapter for cost-free development & tests
  return new MockAdapter(modelOverride);
}
