/**
 * POST /api/billing/checkout
 *
 * Creates a Stripe Checkout Session for plan upgrade.
 * Returns { url } — the client redirects to Stripe-hosted checkout.
 *
 * On success: Stripe redirects to /dashboard/billing?success=1
 * On cancel:  Stripe redirects to /pricing
 *
 * Idempotent: retrieves or creates the Stripe customer for this user.
 */

import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { auth } from "@/lib/auth";
import { isBillingEnabled } from "@/lib/billing-availability";
import { prisma } from "@/lib/prisma";

// ── Stripe price map ─────────────────────────────────────────────────────────
// Set these in .env.local after creating products in the Stripe Dashboard.
const PRICE_IDS: Record<string, Record<"monthly" | "annual", string | undefined>> = {
  pro:  {
    monthly: process.env.STRIPE_PRICE_PRO_MONTHLY,
    annual:  process.env.STRIPE_PRICE_PRO_ANNUAL,
  },
  team: {
    monthly: process.env.STRIPE_PRICE_TEAM_MONTHLY,
    annual:  process.env.STRIPE_PRICE_TEAM_ANNUAL,
  },
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set in environment variables.");
  return new Stripe(key, { apiVersion: "2026-08-26.dahlia" });
}

async function getOrCreateStripeCustomer(
  stripe: Stripe,
  userId: string,
  email: string | null | undefined,
  name: string | null | undefined,
): Promise<string> {
  const subscription = await prisma.subscription.findUnique({
    where: { userId },
    select: { paymentCustomerId: true },
  });

  if (subscription?.paymentCustomerId) return subscription.paymentCustomerId;

  // Create new Stripe customer
  const customer = await stripe.customers.create({
    email: email ?? undefined,
    name:  name  ?? undefined,
    metadata: { skillos_user_id: userId },
  });

  // Persist customer ID
  await prisma.subscription.upsert({
    where:  { userId },
    create: { userId, plan: "free", paymentCustomerId: customer.id },
    update: { paymentCustomerId: customer.id },
  });

  return customer.id;
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  let session;
  try {
    session = await auth();
  } catch {
    session = null;
  }

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!isBillingEnabled()) {
    return NextResponse.json({ error: "Billing is not enabled in this environment", code: "BILLING_DISABLED" }, { status: 503 });
  }

  let body: { plan?: string; interval?: string };
  try {
    body = await req.json() as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_REQUEST" }, { status: 400 });
  }

  const plan     = (body.plan     ?? "pro")     as "pro" | "team";
  const interval = (body.interval ?? "monthly") as "monthly" | "annual";

  if (!["pro", "team"].includes(plan)) {
    return NextResponse.json({ error: "plan must be 'pro' or 'team'", code: "INVALID_PLAN" }, { status: 400 });
  }

  const priceId = PRICE_IDS[plan]?.[interval];
  if (!priceId) {
    return NextResponse.json(
      {
        error: `STRIPE_PRICE_${plan.toUpperCase()}_${interval.toUpperCase()} is not configured in environment variables.`,
        code: "STRIPE_PRICE_NOT_CONFIGURED",
      },
      { status: 503 },
    );
  }

  try {
    const stripe = getStripe();

    const user = await prisma.user.findUnique({
      where:  { id: session.user.id },
      select: { email: true, name: true },
    });

    const customerId = await getOrCreateStripeCustomer(
      stripe,
      session.user.id,
      user?.email,
      user?.name,
    );

    const baseUrl = process.env.NEXT_PUBLIC_URL ?? "http://localhost:3000";

    const checkoutSession = await stripe.checkout.sessions.create({
      customer:   customerId,
      mode:       "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${baseUrl}/dashboard/billing?success=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${baseUrl}/dashboard/subscription?cancelled=1`,
      metadata:    { skillos_user_id: session.user.id, plan, interval },
      subscription_data: {
        metadata: { skillos_user_id: session.user.id, plan },
      },
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      payment_method_types: ["card"],
    });

    return NextResponse.json({ url: checkoutSession.url });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create checkout session";
    process.stderr.write(`[Checkout] Error for user=${session.user.id}: ${message}\n`);
    return NextResponse.json({ error: message, code: "STRIPE_API_ERROR" }, { status: 500 });
  }
}
