/** Canonical access-plan identifiers shared by server and client surfaces. */
export const PLAN_IDS = ["free", "pro", "team", "enterprise"] as const;
export type Plan = (typeof PLAN_IDS)[number];

export function isPlan(plan: string): plan is Plan {
  return (PLAN_IDS as readonly string[]).includes(plan);
}

/** Access overrides precede verified purchased plans; authorization roles never enter this decision. */
export function resolveEffectivePlan(purchasedPlan: string | null | undefined, overridePlan?: string | null): Plan {
  if (overridePlan && isPlan(overridePlan)) return overridePlan;
  return purchasedPlan && isPlan(purchasedPlan) ? purchasedPlan : "free";
}
