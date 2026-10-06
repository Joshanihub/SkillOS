import type { ModelAdapter, ModelRequest, ModelResponse } from "./index";
import {
  EgressPolicyBoundary,
  type DataClassification,
} from "../security/egress-policy-boundary";

export class OpenRouterAdapter implements ModelAdapter {
  readonly id = "openrouter";
  readonly provider = "openrouter" as const;
  readonly defaultModel: string;

  private readonly apiKey?: string;

  constructor(model?: string, apiKey?: string) {
    // Default: anthropic/claude-sonnet-5 per Part E routing table
    this.defaultModel = model || process.env.OPENROUTER_DEFAULT_MODEL || "anthropic/claude-sonnet-5";
    this.apiKey = apiKey;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey || process.env.OPENROUTER_API_KEY);
  }

  async execute(request: ModelRequest): Promise<ModelResponse> {
    // Authoritative defense-in-depth egress assertion: fail closed if unclassified
    const classification = request.metadata?.classification as DataClassification | undefined;
    EgressPolicyBoundary.assertEgressAllowed(classification, "public_hosted_cloud");

    const apiKey = this.apiKey || process.env.OPENROUTER_API_KEY;

    if (!apiKey) {
      throw new Error("OpenRouter API key is not configured. Set OPENROUTER_API_KEY in environment or provide BYOK key.");
    }

    const model = request.model || this.defaultModel;
    const startTime = Date.now();

    const messages = request.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://founderskillos.xyz",
        "X-Title": "SkillOS Labs Inc",
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: request.temperature ?? 0.2,
        max_tokens: request.maxTokens ?? 4096,
        response_format: request.requireJson ? { type: "json_object" } : undefined,
      }),
      signal: request.signal ?? AbortSignal.timeout(60_000),
    });

    const data = (await response.json()) as {
      error?: { message?: string; code?: number };
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };

    if (!response.ok || !data.choices?.[0]?.message?.content) {
      const errMsg = data.error?.message || response.statusText;
      throw new Error(`OpenRouter API error (${response.status}): ${errMsg}`);
    }

    const inputTokens = data.usage?.prompt_tokens ?? 0;
    const outputTokens = data.usage?.completion_tokens ?? 0;

    return {
      content: data.choices[0].message.content,
      tokensUsed: {
        input: inputTokens,
        output: outputTokens,
        total: data.usage?.total_tokens ?? inputTokens + outputTokens,
      },
      model,
      latencyMs: Date.now() - startTime,
      finishReason: data.choices[0].finish_reason,
    };
  }
}
