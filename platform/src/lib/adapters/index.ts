/**
 * SkillOS Provider-Neutral Model Adapter Layer
 *
 * Provides a unified interface for model execution across providers:
 * - Anthropic (Sonnet 4.6 primary, Haiku for fast routing)
 * - OpenAI (Independent evaluation grading to avoid correlated grader bias)
 * - Gemini (Multimodal & fast context)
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

export interface ModelAdapter {
  readonly id: string;
  readonly provider: "anthropic" | "openai" | "gemini" | "mock";
  readonly defaultModel: string;
  isConfigured(): boolean;
  execute(request: ModelRequest): Promise<ModelResponse>;
}

import { AnthropicAdapter } from "./anthropic";
import { OpenAIAdapter } from "./openai";
import { MockAdapter } from "./mock";

export { AnthropicAdapter, OpenAIAdapter, MockAdapter };

export type ProviderType = "anthropic" | "openai" | "gemini" | "mock";

export function getModelAdapter(
  preferredProvider?: ProviderType | string,
  modelOverride?: string
): ModelAdapter {
  const provider = preferredProvider?.toLowerCase();

  if (provider === "mock") {
    return new MockAdapter(modelOverride);
  }

  if (provider === "anthropic") {
    const adapter = new AnthropicAdapter(modelOverride);
    if (adapter.isConfigured()) return adapter;
  }

  if (provider === "openai") {
    const adapter = new OpenAIAdapter(modelOverride);
    if (adapter.isConfigured()) return adapter;
  }

  // Automatic provider resolution based on available environment credentials
  if (process.env.ANTHROPIC_API_KEY) {
    return new AnthropicAdapter(modelOverride);
  }
  if (process.env.OPENAI_API_KEY) {
    return new OpenAIAdapter(modelOverride);
  }

  // Default fallback to mock adapter for cost-free development & tests
  return new MockAdapter(modelOverride);
}
