import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getUserActivationCount } from "@/lib/telemetry/activation-stream";
import { buildPlanPresentation } from "@/lib/plan-presentation";
import { ProfileClient } from "./ProfileClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Profile — Dashboard — SkillOS Labs Inc",
  description: "View and manage your SkillOS developer profile and settings.",
};

export default async function DashboardProfilePage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?from=/dashboard/profile");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      bio: true,
      role: true,
      platformOwnership: { select: { id: true } },
      githubHandle: true,
      createdAt: true,
      accounts: { select: { provider: true } },
      subscription: {
        select: {
          plan: true,
          status: true,
          paymentProvider: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
          cancelAtPeriodEnd: true,
        },
      },
      founderSubscriptionSelection: { select: { selectedPlan: true, startsAt: true, endsAt: true } },
      accessOverrides: {
        where: { status: "active", startsAt: { lte: new Date() }, endsAt: { gt: new Date() } },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { plan: true, status: true, startsAt: true, endsAt: true },
      },
      _count: {
        select: {
          apiKeys: true,
          connectors: true,
          workflows: true,
          memoryRecords: true,
          supportTickets: true,
        },
      },
    },
  });

  if (!user) {
    redirect("/login");
  }

  let skillActivationsCount = 0;
  try {
    const [activationRows, rateLimitSums] = await Promise.all([
      getUserActivationCount(user.id),
      prisma.rateLimitUsage.aggregate({
        where: { userId: user.id },
        _sum: { count: true },
      }),
    ]);
    skillActivationsCount = Math.max(activationRows, rateLimitSums._sum.count ?? 0);
  } catch {
    skillActivationsCount = 0;
  }

  const serializedUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    bio: user.bio,
    role: user.platformOwnership ? "platform_owner" : user.role,
    githubHandle: user.githubHandle,
    linkedProviders: [...new Set(user.accounts.map((account) => account.provider))],
    availableProviders: [
      ...(process.env.GITHUB_ID && process.env.GITHUB_SECRET ? ["github"] : []),
      ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? ["google"] : []),
    ],
    createdAt: user.createdAt.toISOString(),
    subscription: user.subscription
      ? {
          plan: user.subscription.plan,
          status: user.subscription.status,
          currentPeriodEnd: user.subscription.currentPeriodEnd
            ? user.subscription.currentPeriodEnd.toISOString()
            : null,
        }
      : null,
    planPresentation: buildPlanPresentation({
      founderAccess: Boolean(user.platformOwnership),
      effectivePlan: session.user.plan ?? user.subscription?.plan,
      accessSource: session.user.planAccessSource,
      selection: user.founderSubscriptionSelection,
      subscription: user.subscription,
      overrides: user.accessOverrides,
      isOperator: Boolean(user.platformOwnership) || user.role === "admin" || user.role === "platform_owner",
    }),
    counts: {
      apiKeys: user._count.apiKeys,
      connectors: user._count.connectors,
      workflows: user._count.workflows,
      memoryRecords: user._count.memoryRecords,
      supportTickets: user._count.supportTickets,
      skillActivations: skillActivationsCount,
    },
  };

  return <ProfileClient initialUser={serializedUser} />;
}
