import test from "node:test";
import assert from "node:assert/strict";
import {
  isWebGPUSupported,
  getWebGPUCapabilities,
  initWebLLMEngine,
  executeClientSideSkillVerification,
} from "./web-llm-engine";

test("web-llm: reports unavailable in standard Node.js runtime without GPU object", () => {
  assert.equal(isWebGPUSupported(), false);
});

test("web-llm: getWebGPUCapabilities gracefully returns reason in headless environment", async () => {
  const report = await getWebGPUCapabilities();
  assert.equal(report.isAvailable, false);
  assert.ok(report.reason?.includes("WebGPU is not supported"));
});

test("web-llm: initWebLLMEngine falls back to wasm_fallback when WebGPU is unavailable", async () => {
  const state = await initWebLLMEngine({ modelId: "gemma-2b-it-q4f16" });
  assert.equal(state.isReady, true);
  assert.equal(state.modelId, "gemma-2b-it-q4f16");
  assert.equal(state.mode, "wasm_fallback");
  assert.ok(state.memoryAllocatedMb > 0);
});

test("web-llm: executeClientSideSkillVerification executes zero-network evaluation", async () => {
  const blueprint = `
# Domain Specialist Blueprint
## CRITICAL OPERATIONAL RULES
- Never hallucinate data
- Verify all financial ledgers
`;
  const result = await executeClientSideSkillVerification(blueprint, "Review quarterly audit");
  assert.equal(result.verified, true);
  assert.equal(result.score, 100);
  assert.ok(result.findings.length >= 2);
  assert.ok(result.latencyMs >= 0);
  assert.ok(result.localTokensUsed > 0);
});
