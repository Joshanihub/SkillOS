import type { ModelAdapter, ModelRequest, ModelResponse } from "./index";
import {
  EgressPolicyBoundary,
  type DataClassification,
} from "../security/egress-policy-boundary";

export class GeminiAdapter implements ModelAdapter {
  readonly id = "gemini";
  readonly provider = "gemini" as const;
  readonly defaultModel: string;

  private readonly apiKey?: string;

  constructor(model?: string, apiKey?: string) {
    this.defaultModel = model || process.env.GEMINI_DEFAULT_MODEL || "gemini-3.8-flash";
    this.apiKey = apiKey;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey || process.env.SKILLOSUSERGUIDE_API_KEY || process.env.GEMINI_API_KEY);
  }

  async execute(request: ModelRequest): Promise<ModelResponse> {
    // Authoritative defense-in-depth egress assertion: fail closed if unclassified
    const classification = request.metadata?.classification as DataClassification | undefined;
    EgressPolicyBoundary.assertEgressAllowed(classification, "public_hosted_cloud");

    const apiKey = this.apiKey || process.env.SKILLOSUSERGUIDE_API_KEY || process.env.GEMINI_API_KEY;

    if (!apiKey) {
      throw new Error("Gemini API key is not configured. Set SKILLOSUSERGUIDE_API_KEY or GEMINI_API_KEY in environment or provide BYOK key.");
    }

    const model = request.model || this.defaultModel;
    const startTime = Date.now();

    // Separate system messages from user/model messages per Gemini spec
    const systemMessages = request.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");

    const nonSystemMessages = request.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    if (nonSystemMessages.length === 0) {
      nonSystemMessages.push({ role: "user", parts: [{ text: "" }] });
    }

    const generationConfig: Record<string, unknown> = {
      temperature: request.temperature ?? 0.2,
      maxOutputTokens: request.maxTokens ?? 4096,
    };

    if (request.requireJson) {
      generationConfig.responseMimeType = "application/json";
    }

    const payload: Record<string, unknown> = {
      contents: nonSystemMessages,
      generationConfig,
    };

    if (systemMessages) {
      payload.systemInstruction = {
        parts: [{ text: systemMessages }],
      };
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: request.signal ?? AbortSignal.timeout(60_000),
    });

    const data = (await response.json()) as {
      error?: { code?: number; message?: string; status?: string };
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        finishReason?: string;
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    };

    if (!response.ok || data.error) {
      const errMsg = data.error?.message || response.statusText;
      const errCode = data.error?.code || response.status;
      throw new Error(`Gemini API error (${errCode}): ${errMsg}`);
    }

    const candidate = data.candidates?.[0];
    const textPart = candidate?.content?.parts?.find((p) => p.text !== undefined);
    const content = textPart?.text ?? "";

    if (!content && candidate?.finishReason !== "SAFETY") {
      throw new Error("Gemini returned empty response content.");
    }

    const inputTokens = data.usageMetadata?.promptTokenCount ?? 0;
    const outputTokens = data.usageMetadata?.candidatesTokenCount ?? 0;

    return {
      content,
      tokensUsed: {
        input: inputTokens,
        output: outputTokens,
        total: data.usageMetadata?.totalTokenCount ?? inputTokens + outputTokens,
      },
      model,
      latencyMs: Date.now() - startTime,
      finishReason: candidate?.finishReason,
    };
  }
}
