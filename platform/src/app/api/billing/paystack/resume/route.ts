import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Paystack resume is intentionally unavailable until provider state can be
 * confirmed and reconciled for legacy local paused records.
 */
export async function POST(): Promise<NextResponse> {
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

  // A legacy local "paused" status does not prove that Paystack stopped
  // charging. Enabling at Paystack also requires its email token, which this
  // platform does not store. Never claim renewal resumed from a DB-only write.
  return NextResponse.json({
    error: "This legacy paused state cannot be safely resumed from SkillOS. Contact support to reconcile the provider subscription. No state was changed.",
    code: "PAYSTACK_RESUME_UNAVAILABLE",
  }, { status: 409 });
}
