import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Paystack pause is intentionally unavailable until provider and webhook state
 * can be reconciled without treating a pause as cancellation.
 */
export async function POST(): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId: session.user.id },
    select: { plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true },
  });

  if (
    subscription?.paymentProvider !== "paystack" ||
    subscription.status !== "active" ||
    subscription.plan === "free" ||
    !subscription.paymentSubscriptionId?.startsWith("SUB_")
  ) {
    return NextResponse.json({
      error: "This account does not have an active recurring Paystack subscription to manage.",
      code: "SUBSCRIPTION_UNAVAILABLE",
    }, { status: 409 });
  }

  // Paystack's disable operation also emits subscription.disable, which this
  // platform reconciles as cancellation. A database-only pause would falsely
  // tell the owner that recurring charges stopped, so keep this unavailable.
  return NextResponse.json({
    error: "Pausing Paystack subscriptions is not supported yet. No provider or local subscription state was changed.",
    code: "PAYSTACK_PAUSE_UNAVAILABLE",
  }, { status: 409 });
}
