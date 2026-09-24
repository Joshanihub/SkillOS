import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  getPaystackCallbackUrl,
  getPaystackPlanConfiguration,
  initializePaystackTransaction,
  isPaystackBillingEnabled,
  PaystackApiError,
  PaystackConfigurationError,
  type PaystackInterval,
  type PaystackPlan,
} from "@/lib/paystack";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function parseCheckoutRequest(body: unknown): { plan: PaystackPlan; interval: PaystackInterval } | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const candidate = body as Record<string, unknown>;
  const plan = candidate.plan;
  const interval = candidate.interval;
  if ((plan !== "pro" && plan !== "team") || (interval !== "monthly" && interval !== "annual")) return null;
  return { plan, interval };
}

export async function POST(request: NextRequest) {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isPaystackBillingEnabled()) {
    return NextResponse.json({ error: "Paystack billing is not enabled in this environment.", code: "PAYSTACK_BILLING_DISABLED" }, { status: 503 });
  }

  let parsedRequest: { plan: PaystackPlan; interval: PaystackInterval } | null;
  try {
    parsedRequest = parseCheckoutRequest(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_REQUEST" }, { status: 400 });
  }
  if (!parsedRequest) {
    return NextResponse.json({ error: "plan must be pro or team and interval must be monthly or annual.", code: "INVALID_REQUEST" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { email: true },
  });
  if (!user?.email) {
    return NextResponse.json({ error: "A verified account email is required for Paystack checkout.", code: "EMAIL_REQUIRED" }, { status: 409 });
  }

  // Paystack subscriptions do not yet have a self-service plan-change flow in
  // SkillOS. Starting another checkout would create a second billing mandate,
  // so reject it before creating a provider transaction. The sales/support
  // route handles upgrades, downgrades, interval changes, and cancellations.
  const [activeSubscription, recentAttempt] = await Promise.all([
    prisma.subscription.findUnique({
      where: { userId: session.user.id },
      select: { plan: true, status: true, paymentProvider: true },
    }),
    prisma.paymentAttempt.findFirst({
      where: {
        userId: session.user.id,
        provider: "paystack",
        status: { in: ["initialized", "pending"] },
        createdAt: { gte: new Date(Date.now() - 30 * 60 * 1_000) },
      },
      orderBy: { createdAt: "desc" },
      select: { plan: true, interval: true },
    }),
  ]);

  if (activeSubscription?.paymentProvider === "paystack" && activeSubscription.status === "active" && activeSubscription.plan !== "free") {
    return NextResponse.json({
      error: "You already have an active Paystack subscription. Contact billing support to change plans, switch billing intervals, or cancel without creating a second subscription.",
      code: "ACTIVE_SUBSCRIPTION_EXISTS",
    }, { status: 409 });
  }

  if (recentAttempt) {
    return NextResponse.json({
      error: `A ${recentAttempt.plan} ${recentAttempt.interval} checkout is already in progress. Finish it or wait for it to expire before starting another checkout.`,
      code: "CHECKOUT_IN_PROGRESS",
    }, { status: 409 });
  }

  try {
    const configuration = getPaystackPlanConfiguration(parsedRequest.plan, parsedRequest.interval);
    // Paystack permits alphanumeric references plus '.', '=', and '-'.
    const reference = `skillos-${randomUUID()}`;
    const paymentAttempt = await prisma.paymentAttempt.create({
      data: {
        userId: session.user.id,
        provider: "paystack",
        reference,
        plan: parsedRequest.plan,
        interval: parsedRequest.interval,
        expectedAmount: configuration.expectedAmount,
        currency: configuration.currency,
      },
    });

    try {
      const transaction = await initializePaystackTransaction({
        email: user.email,
        reference,
        planCode: configuration.planCode,
        currency: configuration.currency,
        callbackUrl: getPaystackCallbackUrl(reference),
        metadata: {
          skillos_user_id: session.user.id,
          payment_attempt_id: paymentAttempt.id,
          plan: parsedRequest.plan,
          interval: parsedRequest.interval,
        },
      });
      await prisma.paymentAttempt.update({ where: { id: paymentAttempt.id }, data: { status: "pending" } });
      return NextResponse.json({ url: transaction.authorizationUrl, reference: transaction.reference });
    } catch (error) {
      await prisma.paymentAttempt.updateMany({
        where: { id: paymentAttempt.id, status: "initialized" },
        data: { status: "failed", failureCode: "initialization_failed" },
      });
      throw error;
    }
  } catch (error) {
    if (error instanceof PaystackConfigurationError) {
      return NextResponse.json({ error: "Paystack is not fully configured for this plan.", code: "PAYSTACK_CONFIGURATION_ERROR" }, { status: 503 });
    }
    if (error instanceof PaystackApiError) {
      return NextResponse.json({ error: "Paystack could not initialize checkout. No charge has been accepted by SkillOS.", code: "PAYSTACK_API_ERROR" }, { status: 502 });
    }
    process.stderr.write(`[Paystack checkout] Unexpected error userId=${session.user.id}\n`);
    return NextResponse.json({ error: "Could not initialize Paystack checkout.", code: "PAYSTACK_CHECKOUT_FAILED" }, { status: 500 });
  }
}
