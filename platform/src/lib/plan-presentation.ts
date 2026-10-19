import { isFounderPlanSelectionActive, isPlan, type Plan } from "@/lib/plan-registry";

export type PlanAccessSource = "founder_selection" | "administrative_override" | "billing_subscription";

export interface PlanPresentationInput {
  founderAccess: boolean;
  effectivePlan: string | null | undefined;
  accessSource: string | null | undefined;
  selection: { selectedPlan: string; startsAt: Date; endsAt: Date | null } | null;
  subscription: {
    plan: string;
    status: string;
    paymentProvider: string | null;
    currentPeriodStart: Date | null;
    currentPeriodEnd: Date | null;
    cancelAtPeriodEnd: boolean;
  } | null;
  overrides: Array<{ plan: string; status: string; startsAt: Date; endsAt: Date }>;
  now?: Date;
}

export interface PlanPresentation {
  founderAccess: { active: boolean };
  effectiveAccess: { plan: Plan; source: PlanAccessSource };
  founderSelection: null | {
    plan: Plan;
    startsAt: string;
    endsAt: string | null;
    nonExpiring: boolean;
    status: "scheduled" | "active" | "expired";
  };
  purchasedSubscription: {
    plan: Plan;
    status: string;
    paymentProvider: string | null;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  };
  administrativeOverrides: Array<{
    plan: Plan;
    status: string;
    startsAt: string;
    endsAt: string;
  }>;
}

const iso = (date: Date | null): string | null => date?.toISOString() ?? null;
const planOrFree = (plan: string | null | undefined): Plan => plan && isPlan(plan) ? plan : "free";

/** One view model keeps ownership, effective access and commercial billing separate. */
export function buildPlanPresentation(input: PlanPresentationInput): PlanPresentation {
  const now = input.now ?? new Date();
  const selection = input.selection && isPlan(input.selection.selectedPlan) ? input.selection : null;
  const selectionActive = isFounderPlanSelectionActive(selection && {
    plan: selection.selectedPlan,
    startsAt: selection.startsAt,
    endsAt: selection.endsAt,
  }, now);
  const validSource: PlanAccessSource = input.accessSource === "founder_selection" || input.accessSource === "administrative_override"
    ? input.accessSource
    : "billing_subscription";

  return {
    founderAccess: { active: input.founderAccess },
    effectiveAccess: { plan: planOrFree(input.effectivePlan), source: validSource },
    founderSelection: selection ? {
      plan: selection.selectedPlan as Plan,
      startsAt: selection.startsAt.toISOString(),
      endsAt: iso(selection.endsAt),
      nonExpiring: selection.endsAt === null,
      status: selectionActive ? "active" : selection.startsAt > now ? "scheduled" : "expired",
    } : null,
    purchasedSubscription: {
      plan: planOrFree(input.subscription?.plan),
      status: input.subscription?.status ?? "not_provisioned",
      paymentProvider: input.subscription?.paymentProvider ?? null,
      currentPeriodStart: iso(input.subscription?.currentPeriodStart ?? null),
      currentPeriodEnd: iso(input.subscription?.currentPeriodEnd ?? null),
      cancelAtPeriodEnd: input.subscription?.cancelAtPeriodEnd ?? false,
    },
    administrativeOverrides: input.overrides.filter((override) => isPlan(override.plan)).map((override) => ({
      plan: override.plan as Plan,
      status: override.status,
      startsAt: override.startsAt.toISOString(),
      endsAt: override.endsAt.toISOString(),
    })),
  };
}
