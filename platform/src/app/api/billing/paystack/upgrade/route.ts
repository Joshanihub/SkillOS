import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function parseUpgradePlan(body: unknown): "pro" | "team" | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const plan = (body as Record<string, unknown>).newPlan;
  return plan === "pro" || plan === "team" ? plan : null;
}

/**
 * Paystack plan migration is not available as a safe per-subscription API
 * operation. In particular, editing a shared Paystack plan can affect every
 * subscriber. Keep this legacy endpoint explicit and side-effect free until
 * an owner-authorized migration workflow can preserve both payment and period.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  let newPlan: "pro" | "team" | null;
  try {
    newPlan = parseUpgradePlan(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_REQUEST" }, { status: 400 });
  }
  if (!newPlan) {
    return NextResponse.json({ error: "newPlan must be 'pro' or 'team'.", code: "INVALID_REQUEST" }, { status: 400 });
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId: session.user.id },
    select: { paymentProvider: true, status: true, plan: true },
  });
  if (subscription?.paymentProvider !== "paystack" || subscription.status !== "active") {
    return NextResponse.json({
      error: "This account does not have an active Paystack subscription to change.",
      code: "SUBSCRIPTION_UNAVAILABLE",
    }, { status: 409 });
  }

  return NextResponse.json({
    error: "No plan change or charge was made. Paystack plan changes are not safely available per subscription in this integration. Contact billing support to arrange a provider-side migration.",
    code: "PAYSTACK_PLAN_CHANGE_REQUIRES_SUPPORT",
    currentPlan: subscription.plan,
    requestedPlan: newPlan,
    supportUrl: "/contact?topic=billing",
  }, { status: 409 });
}
