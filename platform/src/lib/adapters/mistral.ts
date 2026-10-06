import type { ModelAdapter, ModelRequest, ModelResponse } from "./index";
import {
  EgressPolicyBoundary,
  type DataClassification,
} from "../security/egress-policy-boundary";

export class MistralAdapter implements ModelAdapter {
  readonly id = "mistral";
  readonly provider = "mistral" as const;
  readonly defaultModel: string;

  private readonly apiKey?: string;

  constructor(model?: string, apiKey?: string) {
    this.defaultModel = model || process.env.MISTRAL_DEFAULT_MODEL || "mistral-large-latest";
    this.apiKey = apiKey;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey || process.env.MISTRAL_API_KEY);
  }

  async execute(request: ModelRequest): Promise<ModelResponse> {
    // Authoritative defense-in-depth egress assertion: fail closed if unclassified
    const classification = request.metadata?.classification as DataClassification | undefined;
    EgressPolicyBoundary.assertEgressAllowed(classification, "public_hosted_cloud");

    const apiKey = this.apiKey || process.env.MISTRAL_API_KEY;

    if (!apiKey) {
      throw new Error("Mistral API key is not configured. Set MISTRAL_API_KEY in environment or provide BYOK key.");
    }

    const model = request.model || this.defaultModel;
    const startTime = Date.now();

    const messages = request.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const response = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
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
      message?: string;
      error?: { message?: string };
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };

    if (!response.ok || !data.choices?.[0]?.message?.content) {
      const errMsg = data.error?.message || data.message || response.statusText;
      throw new Error(`Mistral API error (${response.status}): ${errMsg}`);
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
