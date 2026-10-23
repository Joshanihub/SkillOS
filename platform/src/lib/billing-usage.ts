import { isPlan, type Plan } from "@/lib/plan-registry";
import type { PlanQuotaMatrix } from "@/lib/entitlements";

export interface BillingUsageWindow {
  start: Date;
  endExclusive: Date;
  source: "subscription_period" | "utc_calendar_month";
}

interface QuotaUsageRow {
  skillAccessLevel: string;
  count: number;
}

interface OrganizationQuotaUsage {
  orgId: string;
  name: string;
  slug: string;
  plan: string;
  quotaRows: QuotaUsageRow[];
}

interface InvoiceUsageRow {
  currency: string;
  status: string;
  total: number;
  count: number;
}

export interface BillingUsageInput {
  plan: Plan;
  subscriptionStatus: string;
  window: BillingUsageWindow;
  now: Date;
  skillActivations: number;
  activeApiKeys: number;
  completedAiCalls: number;
  inputTokens: number;
  outputTokens: number;
  pricedCostMicrousd: bigint;
  unpricedAiCalls: number;
  invoices: InvoiceUsageRow[];
  personalQuotaRows: QuotaUsageRow[];
  organizations: OrganizationQuotaUsage[];
  quotaMatrix: PlanQuotaMatrix;
}

function countForLevel(rows: QuotaUsageRow[], level: "ordinary" | "premium"): number {
  return rows.reduce((total, row) => total + (row.skillAccessLevel === level ? row.count : 0), 0);
}

function quotaMetric(used: number, limit: number) {
  const unlimited = limit === -1;
  const percentage = unlimited ? null : limit === 0 ? (used === 0 ? 0 : 100) : Math.min(100, Math.round((used / limit) * 100));
  const status = unlimited
    ? "unlimited"
    : used > limit
      ? "exceeded"
      : percentage !== null && percentage >= 80
        ? "warning"
        : "normal";
  return {
    used,
    limit,
    remaining: unlimited ? null : Math.max(0, limit - used),
    percentage,
    status,
  };
}

function quotaSet(rows: QuotaUsageRow[], limits: { ordinary: number; premium: number }) {
  return {
    ordinary: quotaMetric(countForLevel(rows, "ordinary"), limits.ordinary),
    premium: quotaMetric(countForLevel(rows, "premium"), limits.premium),
  };
}

function microusdToUsd(microusd: bigint): string {
  const sign = microusd < 0n ? "-" : "";
  const absolute = microusd < 0n ? -microusd : microusd;
  const whole = absolute / 1_000_000n;
  const fraction = (absolute % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return `${sign}${whole.toString()}${fraction ? `.${fraction}` : ""}`;
}

/** Shapes only persisted metrics; uninstrumented counters remain explicitly unavailable. */
export function buildBillingUsageResponse(input: BillingUsageInput) {
  const paidInvoices = input.invoices
    .filter((invoice) => invoice.status === "paid")
    .map((invoice) => ({ currency: invoice.currency, totalMinorUnits: invoice.total, count: invoice.count }));
  const issuedInvoices = input.invoices
    .filter((invoice) => invoice.status === "issued")
    .map((invoice) => ({ currency: invoice.currency, totalMinorUnits: invoice.total, count: invoice.count }));
  const quotaWarnings: string[] = [];
  const personalQuota = quotaSet(input.personalQuotaRows, input.quotaMatrix[input.plan]);

  for (const level of ["ordinary", "premium"] as const) {
    if (personalQuota[level].status === "warning" || personalQuota[level].status === "exceeded") {
      quotaWarnings.push(`Personal ${level} skill quota is ${personalQuota[level].status} for today.`);
    }
  }

  const organizationQuota = input.organizations.map((organization) => {
    const knownPlan = isPlan(organization.plan) ? input.quotaMatrix[organization.plan] : null;
    const usage = knownPlan ? quotaSet(organization.quotaRows, knownPlan) : null;
    if (usage) {
      for (const level of ["ordinary", "premium"] as const) {
        if (usage[level].status === "warning" || usage[level].status === "exceeded") {
          quotaWarnings.push(`${organization.name} ${level} skill quota is ${usage[level].status} for today.`);
        }
      }
    }
    return {
      id: organization.orgId,
      name: organization.name,
      slug: organization.slug,
      plan: organization.plan,
      quotaSource: knownPlan ? "saved_rate_limit_policy_or_code_fallback" : "unavailable_unknown_plan",
      dailyQuota: usage,
    };
  });

  return {
    currentBillingPeriod: {
      start: input.window.start.toISOString(),
      endExclusive: input.window.endExclusive.toISOString(),
      source: input.window.source,
    },
    subscription: {
      plan: input.plan,
      status: input.subscriptionStatus,
    },
    usage: {
      skillActivations: {
        count: input.skillActivations,
        measuredFrom: "SkillActivation records",
      },
      dailySkillQuota: {
        date: input.now.toISOString().slice(0, 10),
        scope: "personal account",
        quotaSource: "saved_rate_limit_policy_or_code_fallback",
        ...personalQuota,
      },
      organizationDailyQuotas: organizationQuota,
      activeApiKeys: {
        count: input.activeApiKeys,
        measuredFrom: "non-revoked, non-expired ApiKey records",
      },
      aiCalls: {
        completed: input.completedAiCalls,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
        measuredFrom: "completed AiCallRecord records",
      },
      allHttpApiRequests: { status: "not_instrumented" },
      mcpServerInstallations: { status: "not_tracked" },
    },
    cost: {
      modelInference: {
        currency: "USD",
        pricedCostMicrousd: input.pricedCostMicrousd.toString(),
        knownUsd: input.unpricedAiCalls === 0 ? microusdToUsd(input.pricedCostMicrousd) : null,
        unpricedCompletedCalls: input.unpricedAiCalls,
        status: input.unpricedAiCalls === 0 ? "complete_for_recorded_calls" : "partial_unpriced_calls",
      },
      invoices: {
        paid: paidInvoices,
        issued: issuedInvoices,
        measuredFrom: "Invoice records issued during the period",
      },
      nextBillEstimate: { status: "not_computed" },
    },
    recommendations: quotaWarnings,
    dataCoverage: {
      billingUsageWindow: input.window.source,
      skillActivationRows: input.skillActivations === 0
        ? "No SkillActivation records were found for this account and period."
        : "SkillActivation records were found for this account and period.",
    },
  };
}
