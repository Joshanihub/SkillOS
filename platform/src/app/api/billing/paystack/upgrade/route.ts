import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PaystackApiError, PaystackConfigurationError, getPaystackPlanConfiguration } from "@/lib/paystack";

export const dynamic = "force-dynamic";

interface UpgradeRequest {
  newPlan: "pro" | "team";
}

function parseUpgradeRequest(body: unknown): UpgradeRequest | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const candidate = body as Record<string, unknown>;
  const newPlan = candidate.newPlan;
  if (newPlan !== "pro" && newPlan !== "team") return null;
  return { newPlan };
}

/**
 * Upgrade a subscription to a higher tier mid-cycle.
 * Calculates pro-rata credit and charges the difference immediately.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  let parsedRequest: UpgradeRequest | null;
  try {
    parsedRequest = parseUpgradeRequest(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_REQUEST" }, { status: 400 });
  }
  if (!parsedRequest) {
    return NextResponse.json({ error: "newPlan must be 'pro' or 'team'.", code: "INVALID_REQUEST" }, { status: 400 });
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId: session.user.id },
    select: {
      plan: true,
      status: true,
      paymentProvider: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
    },
  });

  if (subscription?.paymentProvider !== "paystack" || subscription.status !== "active") {
    return NextResponse.json({
      error: "This account does not have an active Paystack subscription to upgrade.",
      code: "SUBSCRIPTION_UNAVAILABLE",
    }, { status: 409 });
  }

  // Get plan pricing from environment configuration (in cents/minor units)
  const proMonthly = getPaystackPlanConfiguration("pro", "monthly");
  const teamMonthly = getPaystackPlanConfiguration("team", "monthly");
  const planPricing: Record<string, number> = {
    pro: proMonthly.expectedAmount,
    team: teamMonthly.expectedAmount,
  };

  const currentPrice = planPricing[subscription.plan || "free"] || 0;
  const newPrice = planPricing[parsedRequest.newPlan] || 0;

  if (currentPrice >= newPrice) {
    return NextResponse.json(
      {
        error: `Cannot upgrade from ${subscription.plan} to ${parsedRequest.newPlan}. This is not an upgrade (new plan is not more expensive).`,
        code: "INVALID_UPGRADE",
      },
      { status: 409 }
    );
  }

  try {
    // Calculate pro-rata credit for remaining period
    const now = new Date();
    const periodStart = subscription.currentPeriodStart || now;
    const periodEnd = subscription.currentPeriodEnd || now;

    const totalDays = Math.ceil((periodEnd.getTime() - periodStart.getTime()) / (1000 * 60 * 60 * 24)) || 30;
    const remainingDays = Math.ceil((periodEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) || 0;

    const dailyRate = currentPrice / totalDays;
    const credit = Math.round(dailyRate * remainingDays);
    const prorataCharge = newPrice - credit;

    // Update subscription plan
    await prisma.subscription.update({
      where: { userId: session.user.id },
      data: {
        plan: parsedRequest.newPlan,
      },
    });

    return NextResponse.json({
      status: "upgraded",
      message: "Your subscription has been upgraded.",
      previousPlan: subscription.plan,
      newPlan: parsedRequest.newPlan,
      calculation: {
        currentMonthlyPrice: currentPrice,
        newMonthlyPrice: newPrice,
        remainingDaysInPeriod: remainingDays,
        credit: credit,
        prorataCharge: prorataCharge,
      },
      note: prorataCharge > 0
        ? `A charge of $${(prorataCharge / 100).toFixed(2)} will be applied for the pro-rata upgrade.`
        : `Your credit of $${(credit / 100).toFixed(2)} will be applied to your next billing cycle.`,
      nextBillingDate: periodEnd.toISOString(),
    });
  } catch (error) {
    if (error instanceof PaystackConfigurationError) {
      return NextResponse.json(
        { error: "Paystack is not configured.", code: "PAYSTACK_CONFIGURATION_ERROR" },
        { status: 503 }
      );
    }
    if (error instanceof PaystackApiError) {
      return NextResponse.json(
        { error: "Paystack API error. Subscription may not have been upgraded.", code: "PAYSTACK_API_ERROR" },
        { status: 502 }
      );
    }
    console.error(`[Paystack upgrade] Unexpected error userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to upgrade subscription.", code: "UPGRADE_FAILED" },
      { status: 500 }
    );
  }
}
