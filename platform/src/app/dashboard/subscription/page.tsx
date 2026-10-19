import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getBillingProvider } from "@/lib/billing-availability";
import { buildPlanPresentation } from "@/lib/plan-presentation";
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

  const [dbSubscription, ordinaryUsage, premiumUsage, ordinaryPolicy, premiumPolicy, founderSelection, activeOverrides] = await Promise.all([
    prisma.subscription.findUnique({
      where: { userId },
    }),
    prisma.rateLimitUsage.aggregate({
      where: { userId, date: todayISO, skillAccessLevel: "ordinary" },
      _sum: { count: true },
    }).catch(() => ({ _sum: { count: 0 } })),
    prisma.rateLimitUsage.aggregate({
      where: { userId, date: todayISO, skillAccessLevel: "premium" },
      _sum: { count: true },
    }).catch(() => ({ _sum: { count: 0 } })),
    prisma.rateLimitPolicy.findUnique({
      where: { plan_skillAccessLevel: { plan: userPlan, skillAccessLevel: "ordinary" } },
    }).catch(() => null),
    prisma.rateLimitPolicy.findUnique({
      where: { plan_skillAccessLevel: { plan: userPlan, skillAccessLevel: "premium" } },
    }).catch(() => null),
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

  const quotaMetrics = {
    ordinaryUsed: ordinaryUsage._sum.count ?? 0,
    ordinaryQuota: ordinaryPolicy?.dailyQuota ?? (userPlan === "free" ? 10 : userPlan === "pro" ? 200 : userPlan === "team" ? 500 : null),
    premiumUsed: premiumUsage._sum.count ?? 0,
    premiumQuota: premiumPolicy?.dailyQuota ?? (userPlan === "free" ? 0 : userPlan === "pro" ? 20 : userPlan === "team" ? 100 : null),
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
      searchParams={searchParams}
      quotaMetrics={quotaMetrics}
    />
  );
}
