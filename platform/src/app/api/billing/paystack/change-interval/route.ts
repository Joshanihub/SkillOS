import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function parseInterval(body: unknown): "monthly" | "annual" | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const interval = (body as Record<string, unknown>).newInterval;
  return interval === "monthly" || interval === "annual" ? interval : null;
}

/**
 * Interval migration is kept side-effect free until SkillOS can authorize a
 * replacement subscription and reconcile cancellation of the old mandate.
 * Mutating only the local interval would misstate the provider's next charge.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  let newInterval: "monthly" | "annual" | null;
  try {
    newInterval = parseInterval(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_REQUEST" }, { status: 400 });
  }
  if (!newInterval) {
    return NextResponse.json({ error: "newInterval must be 'monthly' or 'annual'.", code: "INVALID_REQUEST" }, { status: 400 });
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId: session.user.id },
    select: { plan: true, status: true, paymentProvider: true, billingInterval: true },
  });
  if (subscription?.paymentProvider !== "paystack" || subscription.status !== "active" || subscription.plan === "free") {
    return NextResponse.json({
      error: "This account does not have an active paid Paystack subscription to change.",
      code: "SUBSCRIPTION_UNAVAILABLE",
    }, { status: 409 });
  }
  if (subscription.billingInterval === newInterval) {
    return NextResponse.json({ error: `The subscription is already ${newInterval}.`, code: "NO_CHANGE_NEEDED" }, { status: 409 });
  }

  return NextResponse.json({
    error: "No billing interval change or charge was made. This change requires a provider-side subscription migration so the next charge and local period stay aligned.",
    code: "PAYSTACK_INTERVAL_CHANGE_REQUIRES_SUPPORT",
    currentInterval: subscription.billingInterval,
    requestedInterval: newInterval,
    supportUrl: "/contact?topic=billing",
  }, { status: 409 });
}
