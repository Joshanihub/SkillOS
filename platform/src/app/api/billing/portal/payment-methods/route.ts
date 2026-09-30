import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

interface PaymentMethod {
  id: string;
  type: "card" | "bank" | "ussd";
  lastFour: string;
  brand?: string;
  expiryMonth?: number;
  expiryYear?: number;
  bankName?: string;
  isDefault: boolean;
  createdAt: string;
}

/**
 * GET /api/billing/portal/payment-methods
 * Retrieve all payment methods for the user.
 * Currently returns mock data; integrate with Paystack API for real payment methods.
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
        paymentCustomerId: true,
      },
    });

    if (!subscription?.paymentProvider) {
      return NextResponse.json({
        paymentMethods: [],
        message: "No payment methods configured.",
      });
    }

    // TODO: Fetch actual payment methods from Paystack API
    // For now, return template structure

    return NextResponse.json({
      paymentMethods: [] as PaymentMethod[],
      message: "Payment methods will be available after first successful payment.",
      addPaymentMethodUrl: subscription.paymentProvider === "paystack"
        ? "/api/billing/paystack/manage"
        : null,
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
 * Add a new payment method for recurring charges.
 * Currently returns instructions; actual tokenization happens in checkout.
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
      select: { id: true, plan: true, status: true },
    });

    if (!subscription || subscription.status !== "active") {
      return NextResponse.json(
        { error: "Active subscription required to add payment method.", code: "SUBSCRIPTION_REQUIRED" },
        { status: 409 }
      );
    }

    // Redirect to managed payment URL on Paystack
    // Real implementation would tokenize here
    return NextResponse.json({
      message: `Payment method addition initiated via ${paymentChannel}.`,
      next_step: "Redirect user to Paystack management portal.",
      managementUrl: "/api/billing/paystack/manage",
      supportedMethods: ["card", "bank", "ussd", "qr"],
    });
  } catch (error) {
    console.error(`[Payment Methods] Addition failed userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to add payment method.", code: "PAYMENT_METHOD_ADDITION_FAILED" },
      { status: 500 }
    );
  }
}
