import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  estimateAiCallCostMicrousd,
  getModelPriceConfiguration,
  isAiCostTrackingEnabled,
} from "./ai-cost-pricing";

const originalEnvironment = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnvironment };
});

test("AI cost tracker leaves models unpriced until both explicit rates exist", () => {
  delete process.env.AI_COST_GPT_4O_INPUT_USD_PER_MILLION;
  delete process.env.AI_COST_GPT_4O_OUTPUT_USD_PER_MILLION;
  assert.equal(getModelPriceConfiguration("gpt-4o"), null);

  process.env.AI_COST_GPT_4O_INPUT_USD_PER_MILLION = "5.000000";
  assert.throws(() => getModelPriceConfiguration("gpt-4o"), /configured together/);
});

test("AI cost tracker calculates whole micro-USD amounts without floating point loss", () => {
  process.env.AI_COST_GPT_4O_INPUT_USD_PER_MILLION = "5.000000";
  process.env.AI_COST_GPT_4O_OUTPUT_USD_PER_MILLION = "15.000000";
  const price = getModelPriceConfiguration("gpt-4o");
  assert.ok(price);
  assert.equal(estimateAiCallCostMicrousd({ inputTokens: 1_000_000, outputTokens: 1_000_000, price }), 20_000_000n);
  assert.equal(estimateAiCallCostMicrousd({ inputTokens: 1, outputTokens: 0, price }), 5n);
});

test("AI cost tracking remains opt-in", () => {
  process.env.AI_COST_TRACKING_ENABLED = "false";
  assert.equal(isAiCostTrackingEnabled(), false);
  process.env.AI_COST_TRACKING_ENABLED = "true";
  assert.equal(isAiCostTrackingEnabled(), true);
});
