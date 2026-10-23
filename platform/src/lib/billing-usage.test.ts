import assert from "node:assert/strict";
import test from "node:test";
import type { PlanQuotaMatrix } from "./entitlements";
import { buildBillingUsageResponse, type BillingUsageInput } from "./billing-usage";

const quotaMatrix: PlanQuotaMatrix = {
  free: { ordinary: 50, premium: 0 },
  pro: { ordinary: 500, premium: 50 },
  team: { ordinary: 2_000, premium: 200 },
  enterprise: { ordinary: -1, premium: -1 },
};

function usageInput(overrides: Partial<BillingUsageInput> = {}): BillingUsageInput {
  return {
    plan: "free",
    subscriptionStatus: "active",
    window: {
      start: new Date("2026-10-01T00:00:00.000Z"),
      endExclusive: new Date("2026-11-01T00:00:00.000Z"),
      source: "utc_calendar_month",
    },
    now: new Date("2026-10-22T12:00:00.000Z"),
    skillActivations: 0,
    activeApiKeys: 0,
    completedAiCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    pricedCostMicrousd: 0n,
    unpricedAiCalls: 0,
    invoices: [],
    personalQuotaRows: [],
    organizations: [],
    quotaMatrix,
    ...overrides,
  };
}

test("reports zero only for persisted counters with no matching rows and labels untracked metrics", () => {
  const response = buildBillingUsageResponse(usageInput());

  assert.equal(response.usage.skillActivations.count, 0);
  assert.equal(response.usage.dailySkillQuota.ordinary.used, 0);
  assert.equal(response.usage.allHttpApiRequests.status, "not_instrumented");
  assert.equal(response.usage.mcpServerInstallations.status, "not_tracked");
  assert.match(response.dataCoverage.skillActivationRows, /No SkillActivation records/);
});

test("uses saved quota values and reports threshold and exceeded states", () => {
  const configuredQuotas: PlanQuotaMatrix = {
    ...quotaMatrix,
    free: { ordinary: 10, premium: 0 },
  };
  const response = buildBillingUsageResponse(usageInput({
    quotaMatrix: configuredQuotas,
    personalQuotaRows: [
      { skillAccessLevel: "ordinary", count: 8 },
      { skillAccessLevel: "premium", count: 1 },
    ],
  }));

  assert.equal(response.usage.dailySkillQuota.ordinary.percentage, 80);
  assert.equal(response.usage.dailySkillQuota.ordinary.status, "warning");
  assert.equal(response.usage.dailySkillQuota.premium.status, "exceeded");
  assert.equal(response.recommendations.length, 2);
});

test("does not present partially priced inference cost as a complete total", () => {
  const response = buildBillingUsageResponse(usageInput({
    completedAiCalls: 3,
    pricedCostMicrousd: 2_500_000n,
    unpricedAiCalls: 1,
  }));

  assert.equal(response.cost.modelInference.knownUsd, null);
  assert.equal(response.cost.modelInference.pricedCostMicrousd, "2500000");
  assert.equal(response.cost.modelInference.status, "partial_unpriced_calls");
});

test("formats fully priced model cost without floating-point rounding", () => {
  const response = buildBillingUsageResponse(usageInput({ pricedCostMicrousd: 12_340_001n }));

  assert.equal(response.cost.modelInference.knownUsd, "12.340001");
});

test("keeps paid and issued invoice totals separated by currency", () => {
  const response = buildBillingUsageResponse(usageInput({
    invoices: [
      { currency: "KES", status: "paid", total: 150_000, count: 1 },
      { currency: "USD", status: "issued", total: 2_900, count: 1 },
    ],
  }));

  assert.deepEqual(response.cost.invoices.paid, [{ currency: "KES", totalMinorUnits: 150_000, count: 1 }]);
  assert.deepEqual(response.cost.invoices.issued, [{ currency: "USD", totalMinorUnits: 2_900, count: 1 }]);
});
