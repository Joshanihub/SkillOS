import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getBillingProvider, isStripePortalEnabled } from "@/lib/billing-availability";
import { buildPlanPresentation } from "@/lib/plan-presentation";
import { loadPlanQuotaMatrix } from "@/lib/entitlements";
import { isPlan } from "@/lib/plan-registry";
import SubscriptionDashboard from "./SubscriptionDashboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Subscription & Billing — SkillOS Labs Inc",
  description: "View your current plan and upgrade through a configured payment provider.",
};

interface PageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export default async function SubscriptionPage(props: PageProps) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?from=/dashboard/subscription");
  }

  const userId = session.user.id;
  const userPlan = session.user.plan ?? "free";

  const rawSearchParams = props.searchParams ? await props.searchParams : {};
  const searchParams = {
    success: typeof rawSearchParams.success === "string" ? rawSearchParams.success : undefined,
    cancelled: typeof rawSearchParams.cancelled === "string" ? rawSearchParams.cancelled : undefined,
    canceled: typeof rawSearchParams.canceled === "string" ? rawSearchParams.canceled : undefined,
    session_id: typeof rawSearchParams.session_id === "string" ? rawSearchParams.session_id : undefined,
    paystack_reference: typeof rawSearchParams.paystack_reference === "string" ? rawSearchParams.paystack_reference : undefined,
  };

  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayISO = todayStart.toISOString().split("T")[0];

  const pooledQuotaMembership = userPlan === "team" && session.user.orgSlug
    ? await prisma.orgMembership.findFirst({
        where: {
          userId,
          joinedAt: { not: null },
          org: { slug: session.user.orgSlug },
        },
        select: { orgId: true, org: { select: { name: true, plan: true } } },
      })
    : null;
  const quotaUsageScope = pooledQuotaMembership
    ? { userId: null, orgId: pooledQuotaMembership.orgId }
    : { userId, orgId: null };

  const [dbSubscription, ordinaryUsage, premiumUsage, quotaMatrix, founderSelection, activeOverrides] = await Promise.all([
    prisma.subscription.findUnique({
      where: { userId },
    }),
    prisma.rateLimitUsage.aggregate({
      where: { ...quotaUsageScope, date: todayISO, skillAccessLevel: "ordinary" },
      _sum: { count: true },
    }).catch((error: unknown) => {
      console.error("[subscription] ordinary quota usage is unavailable", {
        errorType: error instanceof Error ? error.name : "unknown",
      });
      return { _sum: { count: null } };
    }),
    prisma.rateLimitUsage.aggregate({
      where: { ...quotaUsageScope, date: todayISO, skillAccessLevel: "premium" },
      _sum: { count: true },
    }).catch((error: unknown) => {
      console.error("[subscription] premium quota usage is unavailable", {
        errorType: error instanceof Error ? error.name : "unknown",
      });
      return { _sum: { count: null } };
    }),
    loadPlanQuotaMatrix().catch((error: unknown) => {
      console.error("[subscription] live quota policies are unavailable", {
        errorType: error instanceof Error ? error.name : "unknown",
      });
      return null;
    }),
    prisma.founderSubscriptionSelection.findUnique({
      where: { userId },
      select: { selectedPlan: true, startsAt: true, endsAt: true },
    }),
    prisma.accessOverride.findMany({
      where: { userId, status: "active", startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { plan: true, status: true, startsAt: true, endsAt: true },
    }),
  ]);

  const quotaPlan = pooledQuotaMembership?.org.plan ?? userPlan;
  const quotaPlanKnown = isPlan(quotaPlan);
  const quotaMetrics = {
    ordinaryUsed: ordinaryUsage._sum.count,
    ordinaryQuota: quotaMatrix && quotaPlanKnown
      ? quotaMatrix[quotaPlan].ordinary
      : null,
    premiumUsed: premiumUsage._sum.count,
    premiumQuota: quotaMatrix && quotaPlanKnown
      ? quotaMatrix[quotaPlan].premium
      : null,
    scope: pooledQuotaMembership ? "organization" as const : "personal" as const,
    orgName: pooledQuotaMembership?.org.name ?? null,
  };

  const serializedSubscription = dbSubscription
    ? {
      id: dbSubscription.id,
      plan: dbSubscription.plan,
      status: dbSubscription.status,
      paymentProvider: dbSubscription.paymentProvider,
      paymentCustomerId: dbSubscription.paymentCustomerId,
      canManagePaystackSubscription: dbSubscription.paymentProvider === "paystack" && dbSubscription.paymentSubscriptionId?.startsWith("SUB_") === true,
      currentPeriodStart: dbSubscription.currentPeriodStart?.toISOString() ?? null,
      currentPeriodEnd: dbSubscription.currentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd: dbSubscription.cancelAtPeriodEnd,
      trialEndsAt: dbSubscription.trialEndsAt?.toISOString() ?? null,
    }
    : null;

  const billingProvider = getBillingProvider();
  const planPresentation = buildPlanPresentation({
    founderAccess: session.user.founderAccess === true,
    effectivePlan: userPlan,
    accessSource: session.user.planAccessSource,
    selection: founderSelection,
    subscription: dbSubscription,
    overrides: activeOverrides,
    isOperator: session.user.role === "platform_owner" || session.user.role === "admin" || session.user.founderAccess === true,
  });

  return (
    <SubscriptionDashboard
      user={{
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        plan: userPlan,
        orgSlug: session.user.orgSlug,
      }}
      subscription={serializedSubscription}
      planPresentation={planPresentation}
      billingProvider={billingProvider}
      stripePortalEnabled={isStripePortalEnabled()}
      searchParams={searchParams}
      quotaMetrics={quotaMetrics}
      quotaMatrix={quotaMatrix}
    />
  );
}
