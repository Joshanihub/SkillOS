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
  isOperator?: boolean;
  now?: Date;
}

export interface BasePlanPresentation {
  plan: Plan;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

export interface UserPlanPresentation extends BasePlanPresentation {
  isOperator: false;
  founderAccess?: never;
  effectiveAccess?: never;
  founderSelection?: never;
  purchasedSubscription?: never;
  administrativeOverrides?: never;
}

export interface OperatorPlanPresentation extends BasePlanPresentation {
  isOperator: true;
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

export type PlanPresentation = UserPlanPresentation | OperatorPlanPresentation;

const iso = (date: Date | null): string | null => date?.toISOString() ?? null;
const planOrFree = (plan: string | null | undefined): Plan => plan && isPlan(plan) ? plan : "free";

/**
 * Builds plan presentation for UI views.
 * If isOperator is false (default), strictly returns only public user plan info
 * and drops all internal founder/override/provider fields.
 * If isOperator is true, includes diagnostic ownership and override details.
 */
export function buildPlanPresentation(input: PlanPresentationInput): PlanPresentation {
  const isOperator = input.isOperator ?? false;
  const plan = planOrFree(input.effectivePlan ?? input.subscription?.plan);
  const status = input.subscription?.status ?? "active";
  const currentPeriodEnd = iso(input.subscription?.currentPeriodEnd ?? null);
  const cancelAtPeriodEnd = input.subscription?.cancelAtPeriodEnd ?? false;

  if (!isOperator) {
    return {
      isOperator: false,
      plan,
      status,
      currentPeriodEnd,
      cancelAtPeriodEnd,
    };
  }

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
    isOperator: true,
    plan,
    status,
    currentPeriodEnd,
    cancelAtPeriodEnd,
    founderAccess: { active: input.founderAccess },
    effectiveAccess: { plan, source: validSource },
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
