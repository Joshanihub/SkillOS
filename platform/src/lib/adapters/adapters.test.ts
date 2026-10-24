import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getModelAdapter,
  AnthropicAdapter,
  OpenAIAdapter,
  GeminiAdapter,
  MistralAdapter,
  OpenRouterAdapter,
  ResilientFallbackAdapter,
  type ModelAdapter,
  type ModelRequest,
  type ModelResponse,
} from "./index";
import { supportsCustomAnthropicTemperature } from "./anthropic";

class SuccessfulTestAdapter implements ModelAdapter {
  readonly id = "successful-test-adapter";
  readonly provider = "anthropic" as const;
  readonly defaultModel = "test-model";

  isConfigured(): boolean {
    return true;
  }

  async execute(_request: ModelRequest): Promise<ModelResponse> {
    return {
      content: JSON.stringify({ verdict: "pass", score: 100 }),
      model: this.defaultModel,
      latencyMs: 0,
      tokensUsed: { input: 1, output: 1, total: 2 },
    };
  }
}

test("test adapter returns structured response without network calls", async () => {
  const adapter = new SuccessfulTestAdapter();
  assert.equal(adapter.isConfigured(), true);
  assert.equal(adapter.provider, "anthropic");

  const res = await adapter.execute({
    messages: [
      { role: "system", content: "You are an evaluator." },
      { role: "user", content: "Verify this skill." },
    ],
    requireJson: true,
  });

  assert.ok(res.content.length > 0);
  assert.equal(res.model, "test-model");
  assert.ok(res.tokensUsed.total > 0);
  assert.ok(res.latencyMs >= 0);

  const parsed = JSON.parse(res.content);
  assert.equal(parsed.verdict, "pass");
});

test("getModelAdapter never falls back to a simulated provider", () => {
  assert.throws(() => getModelAdapter("not-configured"), /not configured/);
});

test("AnthropicAdapter instantiates with Sonnet default", () => {
  const adapter = new AnthropicAdapter();
  assert.equal(adapter.provider, "anthropic");
  assert.ok(adapter.defaultModel.includes("sonnet"));
});

test("AnthropicAdapter with BYOK apiKeyOverride reports configured", () => {
  const adapter = new AnthropicAdapter("claude-sonnet-4-6", "sk-ant-test-byok-key");
  assert.equal(adapter.isConfigured(), true);
});

test("Anthropic model capability detection keeps custom temperature only on supported models", () => {
  assert.equal(supportsCustomAnthropicTemperature("claude-sonnet-4-6"), true);
  assert.equal(supportsCustomAnthropicTemperature("claude-haiku-4-5-20251001"), true);
  assert.equal(supportsCustomAnthropicTemperature("claude-sonnet-4-8"), false);
  assert.equal(supportsCustomAnthropicTemperature("claude-sonnet-5"), false);
  assert.equal(supportsCustomAnthropicTemperature("claude-sonnet-5-5"), false);
  assert.equal(supportsCustomAnthropicTemperature("sonnet-latest"), false);
});

test("AnthropicAdapter omits unsupported temperature for Sonnet 5 requests", async () => {
  let requestBody: Record<string, unknown> | undefined;
  const fakeFetch: typeof fetch = async (_input, init) => {
    requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({
      content: [{ type: "text", text: "provider default sampling used" }],
      usage: { input_tokens: 2, output_tokens: 3 },
      stop_reason: "end_turn",
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const adapter = new AnthropicAdapter("claude-sonnet-5", "test-api-key", fakeFetch);

  await adapter.execute({
    messages: [{ role: "user", content: "Run one response" }],
    temperature: 0.7,
    maxTokens: 32,
    metadata: { classification: "public" },
  });

  assert.equal(requestBody?.model, "claude-sonnet-5");
  assert.equal(requestBody?.max_tokens, 32);
  assert.equal(Object.hasOwn(requestBody ?? {}, "temperature"), false);
});

test("AnthropicAdapter preserves custom temperature for Sonnet 4.6", async () => {
  let requestBody: Record<string, unknown> | undefined;
  const fakeFetch: typeof fetch = async (_input, init) => {
    requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({
      content: [{ type: "text", text: "custom sampling used" }],
      usage: { input_tokens: 2, output_tokens: 3 },
      stop_reason: "end_turn",
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const adapter = new AnthropicAdapter("claude-sonnet-4-6", "test-api-key", fakeFetch);

  await adapter.execute({
    messages: [{ role: "user", content: "Run one response" }],
    temperature: 0.3,
    metadata: { classification: "public" },
  });

  assert.equal(requestBody?.temperature, 0.3);
});

test("getModelAdapter resolves with BYOK apiKeyOverride", () => {
  const adapter = getModelAdapter("anthropic", "claude-sonnet-4-6", "sk-ant-test-byok-key");
  assert.equal(adapter.provider, "anthropic");
  assert.equal(adapter.isConfigured(), true);
});

test("OpenAIAdapter instantiates with gpt-5.4 default", () => {
  const adapter = new OpenAIAdapter();
  assert.equal(adapter.provider, "openai");
  assert.ok(adapter.defaultModel.includes("gpt-5.4"));
});

test("GeminiAdapter instantiates with gemini-3.8-flash default", () => {
  const adapter = new GeminiAdapter();
  assert.equal(adapter.provider, "gemini");
  assert.ok(adapter.defaultModel.includes("gemini"));
  assert.equal(typeof adapter.isConfigured(), "boolean");
});

test("GeminiAdapter recognizes GEMINI_API_KEY / WORKFLOW_API_KEY and enforces isolation from SKILLOSUSERGUIDE_API_KEY", () => {
  const origGuide = process.env.SKILLOSUSERGUIDE_API_KEY;
  const origGemini = process.env.GEMINI_API_KEY;
  const origWorkflow = process.env.WORKFLOW_API_KEY;
  try {
    delete process.env.GEMINI_API_KEY;
    delete process.env.WORKFLOW_API_KEY;
    process.env.SKILLOSUSERGUIDE_API_KEY = "test-sk-guide-valid-format-key";
    const isolatedAdapter = new GeminiAdapter();
    // Must NOT be configured with guide assistant key alone
    assert.equal(isolatedAdapter.isConfigured(), false);

    process.env.WORKFLOW_API_KEY = "test-workflow-key";
    const workflowAdapter = new GeminiAdapter();
    assert.equal(workflowAdapter.isConfigured(), true);

    delete process.env.WORKFLOW_API_KEY;
    process.env.GEMINI_API_KEY = "test-gemini-platform-key";
    const configuredAdapter = new GeminiAdapter();
    assert.equal(configuredAdapter.isConfigured(), true);
  } finally {
    if (origGuide !== undefined) process.env.SKILLOSUSERGUIDE_API_KEY = origGuide;
    else delete process.env.SKILLOSUSERGUIDE_API_KEY;
    if (origGemini !== undefined) process.env.GEMINI_API_KEY = origGemini;
    else delete process.env.GEMINI_API_KEY;
    if (origWorkflow !== undefined) process.env.WORKFLOW_API_KEY = origWorkflow;
    else delete process.env.WORKFLOW_API_KEY;
  }
});

test("GeminiAdapter sends its API key in the header instead of the request URL", async () => {
  let capturedUrl: URL | undefined;
  let capturedHeaders: Headers | undefined;
  const fakeFetch: typeof fetch = async (input, init) => {
    capturedUrl = input instanceof Request ? new URL(input.url) : new URL(String(input));
    capturedHeaders = new Headers(init?.headers);
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "Gemini response" }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 3, totalTokenCount: 5 },
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const adapter = new GeminiAdapter("gemini-3.8-flash", "test-gemini-key", fakeFetch);

  const response = await adapter.execute({
    messages: [{ role: "user", content: "Test" }],
    metadata: { classification: "public" },
  });

  assert.equal(response.content, "Gemini response");
  assert.equal(capturedUrl?.search, "");
  assert.equal(capturedHeaders?.get("x-goog-api-key"), "test-gemini-key");
});

test("MistralAdapter instantiates with mistral-large default", () => {
  const adapter = new MistralAdapter();
  assert.equal(adapter.provider, "mistral");
  assert.ok(adapter.defaultModel.includes("mistral"));
  assert.equal(typeof adapter.isConfigured(), "boolean");
});

test("OpenRouterAdapter instantiates with claude-sonnet-5 default", () => {
  const adapter = new OpenRouterAdapter();
  assert.equal(adapter.provider, "openrouter");
  assert.ok(adapter.defaultModel.includes("claude"));
  assert.equal(typeof adapter.isConfigured(), "boolean");
});

test("ResilientFallbackAdapter fails over on transient 503 capacity error", async () => {
  class Failing503Adapter implements ModelAdapter {
    readonly id = "failing-503";
    readonly provider = "anthropic" as const;
    readonly defaultModel = "failing-model";
    isConfigured() {
      return true;
    }
    async execute(): Promise<ModelResponse> {
      throw new Error("Error: UNAVAILABLE (code 503): No capacity available on the server");
    }
  }

  const primary = new Failing503Adapter();
  const fallback = new SuccessfulTestAdapter();

  const resilient = new ResilientFallbackAdapter([primary, fallback]);
  assert.equal(resilient.isConfigured(), true);

  const res = await resilient.execute({
    messages: [{ role: "user", content: "Test prompt under capacity spike" }],
    metadata: { classification: "public" },
  });

  assert.ok(res.content.length > 0);
  assert.equal(res.model, "test-model");
});

test("ResilientFallbackAdapter does NOT fail over on non-transient 400 error", async () => {
  class Failing400Adapter implements ModelAdapter {
    readonly id = "failing-400";
    readonly provider = "anthropic" as const;
    readonly defaultModel = "failing-model";
    isConfigured() {
      return true;
    }
    async execute(): Promise<ModelResponse> {
      throw new Error("HTTP 400: Invalid JSON schema format");
    }
  }

  const primary = new Failing400Adapter();
  const fallback = new SuccessfulTestAdapter();

  const resilient = new ResilientFallbackAdapter([primary, fallback]);

  await assert.rejects(
    async () => {
      await resilient.execute({
        messages: [{ role: "user", content: "Test prompt with schema error" }],
        metadata: { classification: "public" },
      });
    },
    {
      message: "HTTP 400: Invalid JSON schema format",
    }
  );
});
