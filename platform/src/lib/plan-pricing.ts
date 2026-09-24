/**
 * Public commercial prices approved in the September 2026 finance plan.
 * Payment-provider plan amounts must be kept equal to these minor-unit values;
 * checkout independently verifies the configured Paystack amount before access
 * is granted.
 */
export const PLAN_PRICING = {
  pro: { monthlyUsd: 19, annualUsd: 190 },
  team: { monthlyUsd: 79, annualUsd: 790 },
} as const;

export function priceForInterval(plan: "pro" | "team", interval: "monthly" | "annual"): number {
  return interval === "monthly" ? PLAN_PRICING[plan].monthlyUsd : PLAN_PRICING[plan].annualUsd;
}
