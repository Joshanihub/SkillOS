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
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isBillingEnabled()) {
    return NextResponse.json({ error: "Billing is not enabled in this environment" }, { status: 503 });
  }

  const subscription = await prisma.subscription.findUnique({
    where:  { userId: session.user.id },
    select: { paymentCustomerId: true, plan: true },
  });

  if (!subscription?.paymentCustomerId) {
    return NextResponse.json(
      { error: "No billing account found. Please upgrade to a paid plan first." },
      { status: 404 },
    );
  }

  const baseUrl = process.env.NEXT_PUBLIC_URL ?? "http://localhost:3000";
  const stripe  = getStripe();

  const portalSession = await stripe.billingPortal.sessions.create({
    customer:   subscription.paymentCustomerId,
    return_url: `${baseUrl}/dashboard/billing`,
  });

  return NextResponse.json({ url: portalSession.url });
}
