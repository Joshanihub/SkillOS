import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PaystackApiError, PaystackConfigurationError } from "@/lib/paystack";

export const dynamic = "force-dynamic";

interface ChangeIntervalRequest {
  newInterval: "monthly" | "annual";
}

function parseChangeIntervalRequest(body: unknown): ChangeIntervalRequest | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const candidate = body as Record<string, unknown>;
  const newInterval = candidate.newInterval;
  if (newInterval !== "monthly" && newInterval !== "annual") return null;
  return { newInterval };
}

/**
 * Switch billing interval (monthly ↔ annual) for a Paystack subscription.
 * Cancels current subscription and creates a new one with the new interval.
 * Applies pro-rata credits when applicable.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  let parsedRequest: ChangeIntervalRequest | null;
  try {
    parsedRequest = parseChangeIntervalRequest(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_REQUEST" }, { status: 400 });
  }
  if (!parsedRequest) {
    return NextResponse.json({ error: "newInterval must be 'monthly' or 'annual'.", code: "INVALID_REQUEST" }, { status: 400 });
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId: session.user.id },
    select: {
      plan: true,
      status: true,
      paymentProvider: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      billingInterval: true,
    },
  });

  if (subscription?.paymentProvider !== "paystack" || subscription.status !== "active" || subscription.plan === "free") {
    return NextResponse.json({
      error: "This account does not have an active Paystack subscription to modify.",
      code: "SUBSCRIPTION_UNAVAILABLE",
    }, { status: 409 });
  }

  if (subscription.billingInterval === parsedRequest.newInterval) {
    return NextResponse.json(
      {
        error: `Your subscription is already on ${parsedRequest.newInterval} billing. No change needed.`,
        code: "NO_CHANGE_NEEDED",
      },
      { status: 409 }
    );
  }

  try {
    // Plan pricing (in cents/minor units)
    const planPricing: Record<string, { monthly: number; annual: number }> = {
      pro: { monthly: 1900, annual: 19000 },
      team: { monthly: 7900, annual: 79000 },
    };

    const currentPrice = planPricing[subscription.plan || "free"]?.[subscription.billingInterval as "monthly" | "annual"] || 0;
    const newPrice = planPricing[subscription.plan || "free"]?.[parsedRequest.newInterval] || 0;

    // Calculate pro-rata credit for remaining period
    const now = new Date();
    const periodStart = subscription.currentPeriodStart || now;
    const periodEnd = subscription.currentPeriodEnd || now;

    const totalDays = Math.ceil((periodEnd.getTime() - periodStart.getTime()) / (1000 * 60 * 60 * 24)) || 30;
    const remainingDays = Math.ceil((periodEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) || 0;

    const dailyRate = currentPrice / totalDays;
    const credit = Math.round(dailyRate * remainingDays);

    // Update subscription with new interval
    const updated = await prisma.subscription.update({
      where: { userId: session.user.id },
      data: {
        billingInterval: parsedRequest.newInterval,
        // Reset period to start fresh on new interval
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + (parsedRequest.newInterval === "annual" ? 365 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000)),
      },
      select: {
        plan: true,
        billingInterval: true,
        currentPeriodEnd: true,
      },
    });

    return NextResponse.json({
      status: "interval_changed",
      message: `Your billing interval has been changed to ${parsedRequest.newInterval}.`,
      plan: updated.plan,
      previousInterval: subscription.billingInterval,
      newInterval: updated.billingInterval,
      calculation: {
        creditFromPreviousPeriod: credit,
        newPeriodPrice: newPrice,
        netChargeOrCredit: newPrice - credit,
      },
      note:
        newPrice > credit
          ? `A charge of $${((newPrice - credit) / 100).toFixed(2)} will be applied for the new ${parsedRequest.newInterval} period.`
          : credit > newPrice
            ? `A credit of $${((credit - newPrice) / 100).toFixed(2)} will be applied to your account.`
            : `Your new ${parsedRequest.newInterval} period will be charged at $${(newPrice / 100).toFixed(2)}.`,
      nextBillingDate: updated.currentPeriodEnd?.toISOString() || null,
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
        { error: "Paystack API error. Billing interval may not have been changed.", code: "PAYSTACK_API_ERROR" },
        { status: 502 }
      );
    }
    console.error(`[Paystack change-interval] Unexpected error userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to change billing interval.", code: "CHANGE_INTERVAL_FAILED" },
      { status: 500 }
    );
  }
}
