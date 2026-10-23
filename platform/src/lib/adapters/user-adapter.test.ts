import { test } from "node:test";
import assert from "node:assert/strict";
import type { ModelAdapter } from "./index";
import {
  getUserModelAdapter,
  UserModelCredentialUnavailableError,
  type UserModelAdapterDependencies,
} from "./user-adapter";

const fakeAdapter: ModelAdapter = {
  id: "test-adapter",
  provider: "anthropic",
  defaultModel: "test-model",
  isConfigured: () => true,
  execute: async () => ({
    content: "ok",
    model: "test-model",
    latencyMs: 1,
    tokensUsed: { input: 1, output: 1, total: 2 },
  }),
};

function createDependencies(overrides: Partial<UserModelAdapterDependencies> = {}) {
  const calls: Array<{ provider?: string; model?: string; apiKey?: string }> = [];
  const dependencies: UserModelAdapterDependencies = {
    findUserConnector: async () => ({ encryptedConfig: "encrypted-test-value" }),
    decryptConnectorConfig: () => ({ secret: "user-test-key" }),
    resolveModelAdapter: (provider, model, apiKey) => {
      calls.push({ provider, model, apiKey });
      return fakeAdapter;
    },
    ...overrides,
  };
  return { dependencies, calls };
}

test("uses the owner-scoped saved key for the selected provider", async () => {
  let lookup: { userId: string; provider: string } | null = null;
  const { dependencies, calls } = createDependencies({
    findUserConnector: async (userId, provider) => {
      lookup = { userId, provider };
      return { encryptedConfig: "encrypted-test-value" };
    },
  });

  const adapter = await getUserModelAdapter("owner-a", "anthropic", "selected-model", dependencies);

  assert.equal(adapter, fakeAdapter);
  assert.deepEqual(lookup, { userId: "owner-a", provider: "anthropic" });
  assert.deepEqual(calls, [{ provider: "anthropic", model: "selected-model", apiKey: "user-test-key" }]);
});

test("uses the configured platform resolver when the selected provider has no personal key", async () => {
  const { dependencies, calls } = createDependencies({ findUserConnector: async () => null });

  await getUserModelAdapter("owner-a", "openai", undefined, dependencies);

  assert.deepEqual(calls, [{ provider: "openai", model: undefined, apiKey: undefined }]);
});

test("does not reroute to a platform provider when credential lookup fails", async () => {
  let resolverCalled = false;
  const { dependencies } = createDependencies({
    findUserConnector: async () => { throw new Error("database unavailable"); },
    resolveModelAdapter: () => { resolverCalled = true; return fakeAdapter; },
  });

  await assert.rejects(
    getUserModelAdapter("owner-a", "anthropic", undefined, dependencies),
    UserModelCredentialUnavailableError,
  );
  assert.equal(resolverCalled, false);
});

test("does not reroute when a stored credential cannot be decrypted", async () => {
  let resolverCalled = false;
  const { dependencies } = createDependencies({
    decryptConnectorConfig: () => { throw new Error("invalid ciphertext"); },
    resolveModelAdapter: () => { resolverCalled = true; return fakeAdapter; },
  });

  await assert.rejects(
    getUserModelAdapter("owner-a", "anthropic", undefined, dependencies),
    UserModelCredentialUnavailableError,
  );
  assert.equal(resolverCalled, false);
});
