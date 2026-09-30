import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PaystackApiError, PaystackConfigurationError } from "@/lib/paystack";

export const dynamic = "force-dynamic";

/**
 * Resume a paused Paystack recurring subscription.
 * Billing will restart on the next cycle.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId: session.user.id },
    select: { plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true, currentPeriodEnd: true },
  });

  if (subscription?.paymentProvider !== "paystack" || subscription.status !== "paused") {
    return NextResponse.json({
      error: "This account does not have a paused Paystack subscription to resume.",
      code: "SUBSCRIPTION_UNAVAILABLE",
    }, { status: 409 });
  }

  try {
    // Resume subscription
    const updated = await prisma.subscription.update({
      where: { userId: session.user.id },
      data: {
        status: "active",
        pausedAt: null,
      },
      select: {
        plan: true,
        currentPeriodEnd: true,
        paymentProvider: true,
      },
    });

    return NextResponse.json({
      status: "active",
      message: "Your subscription has been resumed.",
      plan: updated.plan,
      nextBillingDate: updated.currentPeriodEnd?.toISOString() || null,
      resumedAt: new Date().toISOString(),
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
        { error: "Paystack API error. Subscription may not have been resumed.", code: "PAYSTACK_API_ERROR" },
        { status: 502 }
      );
    }
    console.error(`[Paystack resume] Unexpected error userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to resume subscription.", code: "RESUME_FAILED" },
      { status: 500 }
    );
  }
}
