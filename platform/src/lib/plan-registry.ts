/** Canonical access-plan identifiers shared by server and client surfaces. */
export const PLAN_IDS = ["free", "pro", "team", "enterprise"] as const;
export type Plan = (typeof PLAN_IDS)[number];

/** Maximum concurrently active SkillOS API keys by plan. */
export const API_KEY_LIMITS: Record<Plan, number> = {
  free: 1,
  pro: 5,
  team: 25,
  enterprise: 999,
};

export interface FounderPlanSelection {
  plan: string;
  startsAt: Date;
  endsAt: Date | null;
}

export function isFounderPlanSelectionActive(
  selection: FounderPlanSelection | null | undefined,
  now = new Date(),
): boolean {
  return Boolean(
    selection &&
    isPlan(selection.plan) &&
    selection.startsAt.getTime() <= now.getTime() &&
    (selection.endsAt === null || selection.endsAt.getTime() > now.getTime()),
  );
}

export function isPlan(plan: string): plan is Plan {
  return (PLAN_IDS as readonly string[]).includes(plan);
}

/** Access overrides precede verified purchased plans; authorization roles never enter this decision. */
export function resolveEffectivePlan(purchasedPlan: string | null | undefined, overridePlan?: string | null): Plan {
  if (overridePlan && isPlan(overridePlan)) return overridePlan;
  return purchasedPlan && isPlan(purchasedPlan) ? purchasedPlan : "free";
}

/** Founder selection changes the plan used for display/testing, never ownership access. */
export function resolveFounderSelectedPlan(
  purchasedPlan: string | null | undefined,
  overridePlan: string | null | undefined,
  selection: FounderPlanSelection | null | undefined,
  now = new Date(),
): Plan {
  if (isFounderPlanSelectionActive(selection, now) && selection) return selection.plan as Plan;
  return resolveEffectivePlan(purchasedPlan, overridePlan);
}
