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
