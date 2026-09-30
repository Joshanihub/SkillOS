import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * GET /api/billing/portal/usage
 * Returns usage analytics for the current billing period.
 * Includes skill activations, MCP servers, API calls, and cost breakdown.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId: session.user.id },
      select: {
        plan: true,
        status: true,
        currentPeriodStart: true,
        currentPeriodEnd: true,
      },
    });

    if (!subscription) {
      return NextResponse.json(
        { error: "No subscription found", code: "SUBSCRIPTION_NOT_FOUND" },
        { status: 404 }
      );
    }

    const periodStart = subscription.currentPeriodStart || new Date();
    const periodEnd = subscription.currentPeriodEnd || new Date();

    // Fetch usage metrics for current period
    const [skillActivations, apiKeys] = await Promise.all([
      prisma.skillActivation.count({
        where: {
          userId: session.user.id,
          createdAt: { gte: periodStart, lte: periodEnd },
        },
      }),
      prisma.apiKey.count({
        where: {
          userId: session.user.id,
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      }),
    ]);

    // Define usage limits by plan
    const planLimits: Record<string, Record<string, number>> = {
      free: {
        skillActivations: 10,
        mcpServers: 1,
        apiCalls: 1000,
      },
      pro: {
        skillActivations: 100,
        mcpServers: 5,
        apiCalls: 100000,
      },
      team: {
        skillActivations: 500,
        mcpServers: 20,
        apiCalls: 1000000,
      },
    };

    const limits = planLimits[subscription.plan] || planLimits.free;

    // Calculate usage percentages
    const skillActivationPercentage = Math.round((skillActivations / limits.skillActivations) * 100);

    return NextResponse.json({
      currentBillingPeriod: {
        start: periodStart.toISOString(),
        end: periodEnd.toISOString(),
      },
      usage: {
        skillActivations: {
          used: skillActivations,
          limit: limits.skillActivations,
          percentage: Math.min(100, skillActivationPercentage),
          status: skillActivationPercentage > 90 ? "warning" : "normal",
        },
        mcpServers: {
          used: 0, // Would need to query MCP server registry
          limit: limits.mcpServers,
          percentage: 0,
          status: "normal",
        },
        apiCalls: {
          used: 0, // Would need to query rate limit tracking
          limit: limits.apiCalls,
          percentage: 0,
          status: "normal",
        },
        activeApiKeys: {
          count: apiKeys,
          status: apiKeys > 0 ? "active" : "none",
        },
      },
      costBreakdown: {
        basePlanCost: subscription.plan === "pro" ? 19 : subscription.plan === "team" ? 79 : 0,
        currency: "USD",
        estimatedNextBill: subscription.plan === "free" ? "Free" : `$${subscription.plan === "pro" ? 19 : 79}.00`,
      },
      recommendations: generateRecommendations(subscription.plan, skillActivationPercentage),
    });
  } catch (error) {
    console.error(`[Usage Portal] Fetch failed userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to fetch usage data.", code: "USAGE_FETCH_FAILED" },
      { status: 500 }
    );
  }
}

/**
 * Generate recommendations based on usage patterns.
 */
function generateRecommendations(plan: string, skillActivationPercentage: number): string[] {
  const recommendations: string[] = [];

  if (skillActivationPercentage > 90 && plan !== "team") {
    recommendations.push("Consider upgrading to Team plan for higher skill activation limits.");
  }

  if (skillActivationPercentage > 100) {
    recommendations.push("You are exceeding your current plan's skill activation limit. Upgrade or reduce usage.");
  }

  if (plan === "free" && skillActivationPercentage > 50) {
    recommendations.push("Unlock more features and higher limits with a Pro or Team plan.");
  }

  if (recommendations.length === 0) {
    recommendations.push("Your usage is within limits. Great job!");
  }

  return recommendations;
}
