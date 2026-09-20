/**
 * POST /api/billing/portal
 *
 * Creates a Stripe Customer Portal session so users can:
 *   - Update payment method
 *   - View invoice history
 *   - Cancel subscription
 *   - Change plan
 *
 * Returns { url } — the client redirects to the Stripe-hosted portal.
 * After actions, Stripe redirects back to /dashboard/billing.
 *
 * Prerequisite: Customer Portal must be enabled and configured in the
 * Stripe Dashboard → Settings → Billing → Customer Portal.
 */

import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { auth } from "@/lib/auth";
import { isBillingEnabled } from "@/lib/billing-availability";
import { prisma } from "@/lib/prisma";

function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set.");
  return new Stripe(key, { apiVersion: "2026-08-26.dahlia" });
}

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

  const subscription = await prisma.subscription.findUnique({
    where:  { userId: session.user.id },
    select: { paymentCustomerId: true, plan: true },
  });

  if (!subscription?.paymentCustomerId) {
    return NextResponse.json(
      { error: "No billing account found. Please upgrade to a paid plan first.", code: "NO_BILLING_ACCOUNT" },
      { status: 404 },
    );
  }

  try {
    const baseUrl = process.env.NEXT_PUBLIC_URL ?? "http://localhost:3000";
    const stripe  = getStripe();

    const portalSession = await stripe.billingPortal.sessions.create({
      customer:   subscription.paymentCustomerId,
      return_url: `${baseUrl}/dashboard/subscription`,
    });

    return NextResponse.json({ url: portalSession.url });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create customer portal session";
    process.stderr.write(`[Portal] Error for user=${session.user.id}: ${message}\n`);
    return NextResponse.json({ error: message, code: "STRIPE_PORTAL_ERROR" }, { status: 500 });
  }
}
