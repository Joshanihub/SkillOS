import type { ModelAdapter, ModelRequest, ModelResponse } from "./index";
import {
  EgressPolicyBoundary,
  type DataClassification,
} from "../security/egress-policy-boundary";

export class OpenAIAdapter implements ModelAdapter {
  readonly id = "openai";
  readonly provider = "openai" as const;
  readonly defaultModel: string;

  private readonly apiKey?: string;

  constructor(model?: string, apiKey?: string) {
    // Default: gpt-5.4 per Part E routing table — used as independent cross-provider evaluation grader only.
    // NOT used for primary skill execution. Separate budget line.
    this.defaultModel = model || process.env.OPENAI_DEFAULT_MODEL || "gpt-5.4";
    this.apiKey = apiKey;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey || process.env.OPENAI_API_KEY);
  }

  async execute(request: ModelRequest): Promise<ModelResponse> {
    // Authoritative defense-in-depth egress assertion: fail closed if unclassified
    const classification = request.metadata?.classification as DataClassification | undefined;
    EgressPolicyBoundary.assertEgressAllowed(classification, "public_hosted_cloud");

    const apiKey = this.apiKey || process.env.OPENAI_API_KEY;

    if (!apiKey) {
      throw new Error("OpenAI API key is not configured. Set OPENAI_API_KEY in environment or provide BYOK key.");
    }

    const model = request.model || this.defaultModel;
    const startTime = Date.now();

    const messages = request.messages.map((m) => ({
      role: m.role,
      content: m.content,
      name: m.name,
    }));

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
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
      error?: { message?: string };
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };

    if (!response.ok || !data.choices?.[0]?.message?.content) {
      throw new Error(`OpenAI API error: ${data.error?.message ?? response.statusText}`);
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
