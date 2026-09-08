import { test } from "node:test";
import assert from "node:assert/strict";
import { getModelAdapter, MockAdapter, AnthropicAdapter, OpenAIAdapter } from "./index";

test("MockAdapter returns structured response without API calls", async () => {
  const adapter = new MockAdapter("mock-test-model");
  assert.equal(adapter.isConfigured(), true);
  assert.equal(adapter.provider, "mock");

  const res = await adapter.execute({
    messages: [
      { role: "system", content: "You are an evaluator." },
      { role: "user", content: "Verify this skill." },
    ],
    requireJson: true,
  });

  assert.ok(res.content.length > 0);
  assert.equal(res.model, "mock-test-model");
  assert.ok(res.tokensUsed.total > 0);
  assert.ok(res.latencyMs >= 0);

  const parsed = JSON.parse(res.content);
  assert.equal(parsed.verdict, "pass");
});

test("getModelAdapter resolves mock provider explicitly", () => {
  const adapter = getModelAdapter("mock");
  assert.equal(adapter.provider, "mock");
});

test("AnthropicAdapter instantiates with Sonnet default", () => {
  const adapter = new AnthropicAdapter();
  assert.equal(adapter.provider, "anthropic");
  assert.ok(adapter.defaultModel.includes("sonnet"));
});

test("OpenAIAdapter instantiates with gpt-4o-mini default", () => {
  const adapter = new OpenAIAdapter();
  assert.equal(adapter.provider, "openai");
  assert.ok(adapter.defaultModel.includes("gpt-4o"));
});
