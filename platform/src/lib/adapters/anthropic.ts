import type { ModelAdapter, ModelRequest, ModelResponse } from "./index";
import {
  EgressPolicyBoundary,
  type DataClassification,
} from "../security/egress-policy-boundary";

const CUSTOM_TEMPERATURE_CUTOFF = { major: 4, minor: 7 } as const;
const CLAUDE_MODEL_VERSION_PATTERN = /^claude-(?:sonnet|opus|haiku|fable|mythos)-(\d+)(?:-(\d+))?(?:-|$)/i;

/** Claude 4.7 and later accept only the provider's default sampling settings. */
export function supportsCustomAnthropicTemperature(model: string): boolean {
  const match = CLAUDE_MODEL_VERSION_PATTERN.exec(model.trim());
  if (!match) return false;

  const major = Number(match[1]);
  const minor = Number(match[2] ?? 0);
  return major < CUSTOM_TEMPERATURE_CUTOFF.major ||
    (major === CUSTOM_TEMPERATURE_CUTOFF.major && minor < CUSTOM_TEMPERATURE_CUTOFF.minor);
}

export class AnthropicAdapter implements ModelAdapter {
  readonly id = "anthropic";
  readonly provider = "anthropic" as const;
  readonly defaultModel: string;

  private readonly apiKey?: string;
  private readonly fetchImplementation: typeof fetch;

  constructor(model?: string, apiKey?: string, fetchImplementation: typeof fetch = fetch) {
    // Default: claude-sonnet-5 per Part E routing table — balanced, 1M ctx, supports prompt caching and MCP
    this.defaultModel = model || process.env.ANTHROPIC_DEFAULT_MODEL || "claude-sonnet-5";
    this.apiKey = apiKey;
    this.fetchImplementation = fetchImplementation;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey || process.env.ANTHROPIC_API_KEY);
  }

  async execute(request: ModelRequest): Promise<ModelResponse> {
    // Authoritative defense-in-depth egress assertion: fail closed if unclassified
    const classification = request.metadata?.classification as DataClassification | undefined;
    EgressPolicyBoundary.assertEgressAllowed(classification, "public_hosted_cloud");

    const apiKey = this.apiKey || process.env.ANTHROPIC_API_KEY;

    if (!apiKey) {
      throw new Error("Anthropic API key is not configured. Set ANTHROPIC_API_KEY in environment or provide BYOK key.");
    }

    const model = request.model || this.defaultModel;
    const startTime = Date.now();

    // Separate system messages from user/assistant messages per Anthropic API spec
    const systemMessages = request.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");

    const nonSystemMessages = request.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      }));

    if (nonSystemMessages.length === 0) {
      nonSystemMessages.push({ role: "user", content: "" });
    }

    const messageBody = {
      model,
      max_tokens: request.maxTokens ?? 4096,
      ...(supportsCustomAnthropicTemperature(model)
        ? { temperature: request.temperature ?? 0.2 }
        : {}),
      system: systemMessages || undefined,
      messages: nonSystemMessages,
    };

    const response = await this.fetchImplementation("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify(messageBody),
      signal: request.signal ?? AbortSignal.timeout(60_000),
    });

    const data = (await response.json()) as {
      error?: { message?: string };
      content?: Array<{ text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
      stop_reason?: string;
    };

    if (!response.ok || !data.content?.[0]?.text) {
      throw new Error(`Anthropic API error: ${data.error?.message ?? response.statusText}`);
    }

    const inputTokens = data.usage?.input_tokens ?? 0;
    const outputTokens = data.usage?.output_tokens ?? 0;

    return {
      content: data.content[0].text,
      tokensUsed: {
        input: inputTokens,
        output: outputTokens,
        total: inputTokens + outputTokens,
      },
      model,
      latencyMs: Date.now() - startTime,
      finishReason: data.stop_reason,
    };
  }
}
