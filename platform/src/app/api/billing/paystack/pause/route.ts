import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PaystackApiError, PaystackConfigurationError } from "@/lib/paystack";

export const dynamic = "force-dynamic";

/**
 * Pause a Paystack recurring subscription temporarily.
 * No charge will be applied until resumed.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId: session.user.id },
    select: { plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true },
  });

  if (subscription?.paymentProvider !== "paystack" || subscription.status !== "active" || subscription.plan === "free") {
    return NextResponse.json({
      error: "This account does not have an active Paystack subscription to pause.",
      code: "SUBSCRIPTION_UNAVAILABLE",
    }, { status: 409 });
  }

  try {
    // Update subscription status to paused
    await prisma.subscription.update({
      where: { userId: session.user.id },
      data: { status: "paused", pausedAt: new Date() },
    });

    return NextResponse.json({
      status: "paused",
      message: "Your subscription has been paused. You will not be charged until you resume it.",
      resumeLink: `${process.env.NEXT_PUBLIC_URL}/dashboard/billing?action=resume`,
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
        { error: "Paystack API error. Subscription may not have been paused.", code: "PAYSTACK_API_ERROR" },
        { status: 502 }
      );
    }
    console.error(`[Paystack pause] Unexpected error userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to pause subscription.", code: "PAUSE_FAILED" },
      { status: 500 }
    );
  }
}
