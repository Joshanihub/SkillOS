import assert from "node:assert/strict";
import test from "node:test";
import { createUnconfiguredProviderModelSummary } from "./sync-model-intelligence";

test("unconfigured model providers report no live models", () => {
  for (const provider of ["Anthropic", "OpenAI", "Google"]) {
    assert.deepEqual(createUnconfiguredProviderModelSummary(provider), {
      provider,
      configured: false,
      modelCount: 0,
      sampleModels: [],
    });
  }
});
