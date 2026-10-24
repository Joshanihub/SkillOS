import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PLAN_PRICING } from "@/lib/plan-pricing";
import { calculateAddonCost, getActiveAddons } from "@/lib/usage-addons";
import { isStripePortalEnabled } from "@/lib/billing-availability";
import { createStripeBillingPortalUrl, getStripePortalReturnUrl } from "@/lib/stripe-billing-portal";
import { getStripeClient } from "@/lib/stripe-client";
import { randomUUID } from "node:crypto";

export const dynamic = "force-dynamic";

async function resolveBillingSession() {
  try {
    return await auth();
  } catch {
    // Auth.js may throw synchronously when request context is unavailable.
    // Treat both sync and async session failures as unauthenticated.
    return null;
  }
}

/**
 * GET /api/billing/portal
 * Returns comprehensive billing dashboard data for authenticated user.
 * Includes subscription, invoice summaries, add-ons, pricing, and provider-management actions.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await resolveBillingSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId: session.user.id },
      select: {
        id: true,
        plan: true,
        status: true,
        paymentProvider: true,
        billingInterval: true,
        currentPeriodStart: true,
        currentPeriodEnd: true,
        cancelAtPeriodEnd: true,
        pausedAt: true,
        createdAt: true,
      },
    });

    const [invoices, activeAddons] = await Promise.all([
      prisma.invoice.findMany({
        where: { userId: session.user.id },
        orderBy: { issuedAt: "desc" },
        take: 10,
        select: {
          id: true,
          reference: true,
          plan: true,
          interval: true,
          total: true,
          currency: true,
          status: true,
          refunds: {
            where: { status: "processed" },
            select: { amount: true, currency: true },
          },
          issuedAt: true,
          periodStart: true,
          periodEnd: true,
        },
      }),
      subscription ? getActiveAddons(subscription.id) : Promise.resolve([]),
    ]);

    const addonCost = subscription ? await calculateAddonCost(subscription.id) : 0;

    // Get plan pricing from canonical source (in USD, convert to cents for calculation)
    const planPricing: Record<string, Record<string, number>> = {
      pro: { monthly: PLAN_PRICING.pro.monthlyUsd * 100, annual: PLAN_PRICING.pro.annualUsd * 100 },
      team: { monthly: PLAN_PRICING.team.monthlyUsd * 100, annual: PLAN_PRICING.team.annualUsd * 100 },
    };

    const basePriceMonthly = subscription && subscription.plan !== "free"
      ? (planPricing[subscription.plan]?.[subscription.billingInterval as "monthly" | "annual"] || 0) / 12
      : 0;

    return NextResponse.json({
      subscription: subscription ? {
        plan: subscription.plan,
        status: subscription.status,
        billingInterval: subscription.billingInterval,
        paymentProvider: subscription.paymentProvider,
        currentPeriodStart: subscription.currentPeriodStart?.toISOString(),
        currentPeriodEnd: subscription.currentPeriodEnd?.toISOString(),
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        isPaused: subscription.pausedAt !== null,
        pausedAt: subscription.pausedAt?.toISOString(),
        createdAt: subscription.createdAt.toISOString(),
      } : null,
      pricing: {
        basePriceMonthly: basePriceMonthly.toFixed(2),
        addonsCostMonthly: addonCost.toFixed(2),
        totalMonthly: (basePriceMonthly + addonCost).toFixed(2),
        currency: "USD",
      },
      recentInvoices: invoices.map((invoice) => ({
        id: invoice.id,
        reference: invoice.reference,
        plan: invoice.plan,
        interval: invoice.interval,
        amount: (invoice.total / 100).toFixed(2),
        currency: invoice.currency,
        status: invoice.status,
        refundedAmountMinorUnits: invoice.refunds.reduce((sum, refund) => sum + refund.amount, 0),
        refundedAmount: (invoice.refunds.reduce((sum, refund) => sum + refund.amount, 0) / 100).toFixed(2),
        refundCurrency: invoice.refunds[0]?.currency ?? invoice.currency,
        issuedAt: invoice.issuedAt.toISOString(),
        periodStart: invoice.periodStart.toISOString(),
        periodEnd: invoice.periodEnd.toISOString(),
        downloadUrl: `/api/billing/invoices/${invoice.id}?format=text`,
        downloadFormats: {
          pdf: `/api/billing/invoices/${invoice.id}?format=pdf`,
          text: `/api/billing/invoices/${invoice.id}?format=text`,
        },
      })),
      activeAddons: activeAddons.map((addon) => ({
        id: addon.id,
        type: addon.addonType,
        quantity: addon.quantity,
        monthlyPrice: addon.monthlyPriceUsd.toString(),
      })),
      actions: {
        manageSubscription: subscription?.paymentProvider === "paystack" && subscription.status === "active"
          ? "/api/billing/paystack/manage"
          : null,
        upgradeUrl: subscription?.plan === "free" ? "/billing/upgrade" : null,
        managePaymentMethod: subscription?.paymentProvider === "paystack" ? "/api/billing/paystack/manage" : null,
      },
    });
  } catch (error) {
    console.error(`[Billing Portal] Dashboard fetch failed userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to fetch billing dashboard.", code: "DASHBOARD_FETCH_FAILED" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/billing/portal
 * Creates a short-lived Stripe portal session for the authenticated account's
 * server-stored customer. The request never accepts a customer ID or return URL.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestId = randomUUID();
  const session = await resolveBillingSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  if (!isStripePortalEnabled()) {
    return NextResponse.json(
      { error: "Stripe billing management is not enabled in this environment.", code: "STRIPE_PORTAL_DISABLED" },
      { status: 503 },
    );
  }

  let subscription: { paymentProvider: string | null; paymentCustomerId: string | null } | null;
  try {
    subscription = await prisma.subscription.findUnique({
      where: { userId: session.user.id },
      select: { paymentProvider: true, paymentCustomerId: true },
    });
  } catch (error) {
    console.error("[Billing Portal] Could not load the signed-in account's Stripe customer.", {
      component: "stripe-billing-portal",
      check: "owner-subscription-read",
      requestId,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json(
      { error: "Billing details could not be checked. No portal session was created.", code: "BILLING_STATE_UNAVAILABLE", requestId },
      { status: 503 },
    );
  }

  if (subscription?.paymentProvider !== "stripe" || !subscription.paymentCustomerId?.startsWith("cus_")) {
    return NextResponse.json(
      { error: "A linked Stripe customer is required to manage billing.", code: "STRIPE_CUSTOMER_REQUIRED" },
      { status: 409 },
    );
  }

  const returnUrl = getStripePortalReturnUrl({
    publicUrl: process.env.NEXT_PUBLIC_URL,
    vercelUrl: process.env.VERCEL_URL,
    environment: process.env.NODE_ENV,
    requestOrigin: request.nextUrl.origin,
  });
  if (!returnUrl) {
    console.error("[Billing Portal] Stripe return URL is not configured safely.", {
      component: "stripe-billing-portal",
      check: "trusted-return-origin",
      requestId,
    });
    return NextResponse.json(
      { error: "Billing return URL is not configured. Contact the platform operator.", code: "STRIPE_RETURN_URL_NOT_CONFIGURED", requestId },
      { status: 503 },
    );
  }

  try {
    const portalUrl = await createStripeBillingPortalUrl(
      getStripeClient(),
      subscription.paymentCustomerId,
      returnUrl,
    );
    return NextResponse.json(
      { url: portalUrl },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[Billing Portal] Stripe did not create a valid hosted portal session.", {
      component: "stripe-billing-portal",
      check: "stripe-portal-session-create",
      requestId,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json(
      { error: "Stripe could not open billing management. No payment or subscription change was made.", code: "STRIPE_PORTAL_UNAVAILABLE", requestId },
      { status: 502 },
    );
  }
}
