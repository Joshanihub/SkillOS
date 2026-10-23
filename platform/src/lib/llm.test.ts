import { test } from "node:test";
import assert from "node:assert/strict";
import type { ModelAdapter } from "./adapters";
import { resolveLlmCallConfiguration, type LlmCallConfigurationDependencies } from "./llm";

const fakeAdapter: ModelAdapter = {
  id: "test-adapter",
  provider: "gemini",
  defaultModel: "test-model",
  isConfigured: () => true,
  execute: async () => ({
    content: "ok",
    model: "test-model",
    latencyMs: 1,
    tokensUsed: { input: 1, output: 1, total: 2 },
  }),
};

function createDependencies(settings: { defaultProvider: string; temperatureMode: string } | null) {
  const resolved: Array<{ path: "user" | "platform"; userId?: string; provider?: string; model?: string }> = [];
  const dependencies: LlmCallConfigurationDependencies = {
    loadUserSettings: async () => settings,
    resolveUserAdapter: async (userId, provider, model) => {
      resolved.push({ path: "user", userId, provider, model });
      return fakeAdapter;
    },
    resolvePlatformAdapter: (provider, model) => {
      resolved.push({ path: "platform", provider, model });
      return fakeAdapter;
    },
  };
  return { dependencies, resolved };
}

test("account-scoped calls apply saved provider and temperature preferences", async () => {
  const { dependencies, resolved } = createDependencies({ defaultProvider: "google", temperatureMode: "creative" });

  const config = await resolveLlmCallConfiguration({ userId: "owner-a" }, dependencies);

  assert.equal(config.adapter, fakeAdapter);
  assert.equal(config.temperature, 0.7);
  assert.deepEqual(resolved, [{ path: "user", userId: "owner-a", provider: "gemini", model: undefined }]);
});

test("explicit provider and temperature override saved preferences", async () => {
  const { dependencies, resolved } = createDependencies({ defaultProvider: "anthropic", temperatureMode: "creative" });

  const config = await resolveLlmCallConfiguration({
    userId: "owner-a",
    provider: "openai",
    model: "chosen-model",
    temperature: 0.05,
  }, dependencies);

  assert.equal(config.temperature, 0.05);
  assert.deepEqual(resolved, [{ path: "user", userId: "owner-a", provider: "openai", model: "chosen-model" }]);
});

test("calls without a user use the platform resolver and balanced temperature", async () => {
  const { dependencies, resolved } = createDependencies(null);

  const config = await resolveLlmCallConfiguration({}, dependencies);

  assert.equal(config.temperature, 0.2);
  assert.deepEqual(resolved, [{ path: "platform", provider: undefined, model: undefined }]);
});

test("invalid persisted preference values normalize to configured-provider fallback", async () => {
  const { dependencies, resolved } = createDependencies({ defaultProvider: "retired-provider", temperatureMode: "unsupported" });

  const config = await resolveLlmCallConfiguration({ userId: "owner-a" }, dependencies);

  assert.equal(config.temperature, 0.2);
  assert.deepEqual(resolved, [{ path: "user", userId: "owner-a", provider: "resilient", model: undefined }]);
});
