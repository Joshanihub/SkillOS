import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isPlan, loadPlanQuotaMatrix } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { buildBillingUsageResponse, type BillingUsageWindow } from "@/lib/billing-usage";

export const dynamic = "force-dynamic";

/**
 * GET /api/billing/portal/usage
 * Reports persisted usage and billing records for the authenticated account.
 * Request parameters are intentionally ignored: callers cannot inspect another
 * account by supplying a user ID or an arbitrary billing window.
 */
export async function GET(_request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const now = new Date();
    const [subscription, apiKeys, quotaMatrix, orgMemberships] = await Promise.all([
      prisma.subscription.findUnique({
        where: { userId: session.user.id },
        select: {
          plan: true,
          status: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
        },
      }),
      prisma.apiKey.count({
        where: {
          userId: session.user.id,
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      }),
      loadPlanQuotaMatrix(),
      prisma.orgMembership.findMany({
        where: { userId: session.user.id, joinedAt: { not: null } },
        select: {
          orgId: true,
          org: { select: { slug: true, name: true, plan: true } },
        },
      }),
    ]);

    const plan = subscription && isPlan(subscription.plan) ? subscription.plan : "free";
    const window = resolveWindow(subscription?.currentPeriodStart ?? null, subscription?.currentPeriodEnd ?? null, now);
    const today = now.toISOString().slice(0, 10);
    const orgIds = orgMemberships.map((membership) => membership.orgId);

    const [skillActivations, aiCallAggregate, unpricedAiCalls, invoiceTotals, personalQuotaRows, orgQuotaRows] = await Promise.all([
      prisma.skillActivation.count({
        where: { userId: session.user.id, createdAt: { gte: window.start, lt: window.endExclusive } },
      }),
      prisma.aiCallRecord.aggregate({
        where: { userId: session.user.id, status: "completed", createdAt: { gte: window.start, lt: window.endExclusive } },
        _count: { _all: true },
        _sum: { inputTokens: true, outputTokens: true, costMicrousd: true },
      }),
      prisma.aiCallRecord.count({
        where: {
          userId: session.user.id,
          status: "completed",
          costMicrousd: null,
          createdAt: { gte: window.start, lt: window.endExclusive },
        },
      }),
      prisma.invoice.groupBy({
        by: ["currency", "status"],
        where: { userId: session.user.id, issuedAt: { gte: window.start, lt: window.endExclusive } },
        _sum: { total: true },
        _count: { _all: true },
      }),
      prisma.rateLimitUsage.findMany({
        where: { userId: session.user.id, orgId: null, date: today },
        select: { skillAccessLevel: true, count: true },
      }),
      orgIds.length === 0
        ? Promise.resolve([])
        : prisma.rateLimitUsage.findMany({
            where: { orgId: { in: orgIds }, userId: null, date: today },
            select: { orgId: true, skillAccessLevel: true, count: true },
          }),
    ]);

    return NextResponse.json(buildBillingUsageResponse({
      plan,
      subscriptionStatus: subscription?.status ?? "not_recorded",
      window,
      now,
      skillActivations,
      activeApiKeys: apiKeys,
      completedAiCalls: aiCallAggregate._count._all,
      inputTokens: aiCallAggregate._sum.inputTokens ?? 0,
      outputTokens: aiCallAggregate._sum.outputTokens ?? 0,
      pricedCostMicrousd: aiCallAggregate._sum.costMicrousd ?? 0n,
      unpricedAiCalls,
      invoices: invoiceTotals.map((invoice) => ({
        currency: invoice.currency,
        status: invoice.status,
        total: invoice._sum.total ?? 0,
        count: invoice._count._all,
      })),
      personalQuotaRows,
      organizations: orgMemberships.map((membership) => ({
        orgId: membership.orgId,
        name: membership.org.name,
        slug: membership.org.slug,
        plan: membership.org.plan,
        quotaRows: orgQuotaRows.filter((row) => row.orgId === membership.orgId),
      })),
      quotaMatrix,
    }));
  } catch (error) {
    console.error("[Billing usage] Failed to read recorded usage for authenticated account.", {
      component: "billing-usage",
      check: "database-usage-query",
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "Recorded billing usage could not be loaded. Retry shortly.", code: "USAGE_FETCH_FAILED" },
      { status: 503 },
    );
  }
}

function resolveWindow(periodStart: Date | null, periodEnd: Date | null, now: Date): BillingUsageWindow {
  if (periodStart && periodEnd && periodStart < periodEnd) {
    return { start: periodStart, endExclusive: periodEnd, source: "subscription_period" };
  }
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const endExclusive = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { start, endExclusive, source: "utc_calendar_month" };
}
