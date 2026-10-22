import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPaystackSubscriptionManagementLink, PaystackApiError, PaystackConfigurationError } from "@/lib/paystack";

export const dynamic = "force-dynamic";

/**
 * GET /api/billing/portal/payment-methods
 * Payment credentials are managed by the payment provider and are not stored by SkillOS.
 * This endpoint returns a provider handoff when the account has a recurring Paystack plan.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId: session.user.id },
      select: {
        paymentProvider: true,
        paymentSubscriptionId: true,
        plan: true,
        status: true,
      },
    });

    if (!subscription?.paymentProvider) {
      return NextResponse.json({
        paymentMethods: [],
        message: "No payment provider is linked to this account.",
      });
    }

    const hasManagedPaystackSubscription =
      subscription.paymentProvider === "paystack" &&
      subscription.status === "active" &&
      subscription.plan !== "free" &&
      subscription.paymentSubscriptionId?.startsWith("SUB_");

    return NextResponse.json({
      paymentMethods: [],
      paymentMethodsExposed: false,
      message: "SkillOS does not store or expose payment credentials. Use the payment provider to view or update them.",
      managePaymentMethodEndpoint: hasManagedPaystackSubscription ? "/api/billing/paystack/manage" : null,
    });
  } catch (error) {
    console.error(`[Payment Methods] Fetch failed userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to fetch payment methods.", code: "PAYMENT_METHODS_FETCH_FAILED" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/billing/portal/payment-methods
 * Return the owner's hosted Paystack management link. The provider controls
 * which payment methods can be added; this endpoint does not claim a method
 * was added until the provider confirms it.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON", code: "INVALID_REQUEST" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid body", code: "INVALID_REQUEST" }, { status: 400 });
  }

  const { paymentChannel } = body as Record<string, unknown>;

  if (!paymentChannel || !["card", "bank", "ussd"].includes(paymentChannel as string)) {
    return NextResponse.json(
      { error: "paymentChannel must be 'card', 'bank', or 'ussd'.", code: "INVALID_REQUEST" },
      { status: 400 }
    );
  }

  try {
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
      return NextResponse.json(
        { error: "An active recurring Paystack subscription is required for hosted payment method management.", code: "SUBSCRIPTION_REQUIRED" },
        { status: 409 }
      );
    }

    const management = await getPaystackSubscriptionManagementLink(subscription.paymentSubscriptionId);
    return NextResponse.json({
      status: "action_required",
      provider: "paystack",
      requestedPaymentChannel: paymentChannel,
      requestedPaymentChannelApplied: false,
      message: "Open the hosted Paystack page to update payment details. Paystack determines the available methods; no payment method has been added yet.",
      managementUrl: management.url,
    });
  } catch (error) {
    if (error instanceof PaystackConfigurationError) {
      return NextResponse.json({ error: "Paystack payment management is not configured.", code: "PAYSTACK_CONFIGURATION_ERROR" }, { status: 503 });
    }
    if (error instanceof PaystackApiError) {
      return NextResponse.json({ error: "Paystack could not open payment management. No payment method was changed.", code: "PAYSTACK_MANAGEMENT_ERROR" }, { status: 502 });
    }
    console.error(`[Payment Methods] Addition failed userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to add payment method.", code: "PAYMENT_METHOD_ADDITION_FAILED" },
      { status: 500 }
    );
  }
}
