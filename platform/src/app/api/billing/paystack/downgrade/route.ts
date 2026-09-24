import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const planRank = { free: 0, pro: 1, team: 2, enterprise: 3 } as const;
type DowngradeTarget = "free" | "pro";

function parseTarget(body: unknown): DowngradeTarget | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const target = (body as Record<string, unknown>).targetPlan;
  return target === "free" || target === "pro" ? target : null;
}

/**
 * Applies an immediate entitlement downgrade only to a non-recurring Paystack period.
 *
 * This never refunds a charge or disables a recurring mandate. Recurring SUB_…
 * subscriptions must be changed at Paystack's hosted management page instead.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });

  const targetPlan = parseTarget(await request.json().catch(() => null));
  if (!targetPlan) return NextResponse.json({ error: "targetPlan must be free or pro.", code: "INVALID_REQUEST" }, { status: 400 });

  const subscription = await prisma.subscription.findUnique({
    where: { userId: session.user.id },
    select: { id: true, plan: true, status: true, paymentProvider: true, paymentSubscriptionId: true },
  });
  if (!subscription || subscription.paymentProvider !== "paystack" || subscription.status !== "active" || subscription.plan === "free") {
    return NextResponse.json({ error: "No active Paystack paid period is available for downgrade.", code: "NO_ACTIVE_PAYSTACK_PERIOD" }, { status: 409 });
  }
  if (subscription.paymentSubscriptionId?.startsWith("SUB_")) {
    return NextResponse.json({ error: "This is a recurring Paystack subscription. Use Paystack subscription management to cancel or contact billing support to change tiers.", code: "PAYSTACK_RECURRING_SUBSCRIPTION" }, { status: 409 });
  }
  const currentRank = planRank[subscription.plan as keyof typeof planRank];
  if (currentRank === undefined || planRank[targetPlan] >= currentRank) {
    return NextResponse.json({ error: "Choose a plan lower than your current plan.", code: "NOT_A_DOWNGRADE" }, { status: 409 });
  }

  const updatedSubscription = await prisma.subscription.update({
    where: { id: subscription.id },
    data: { plan: targetPlan, verticalAddons: "", cancelAtPeriodEnd: false },
    select: { plan: true, currentPeriodEnd: true },
  });
  return NextResponse.json({
    plan: updatedSubscription.plan,
    effective: "immediate",
    currentPeriodEnd: updatedSubscription.currentPeriodEnd?.toISOString() ?? null,
  });
}
