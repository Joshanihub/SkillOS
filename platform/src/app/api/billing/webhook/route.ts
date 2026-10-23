/**
 * POST /api/billing/webhook
 *
 * Stripe webhook handler. Verifies the Stripe-Signature header using
 * STRIPE_WEBHOOK_SECRET before processing any event.
 *
 * Events handled:
 *   checkout.session.completed      → activate paid plan
 *   customer.subscription.updated   → sync plan changes / renewals
 *   customer.subscription.deleted   → downgrade to free
 *   invoice.finalized / paid / voided / marked_uncollectible → persist invoice lifecycle
 *   invoice.payment_failed          → persist invoice, reconcile current subscription, notify owner
 *
 * IMPORTANT: This route must be excluded from CSRF / body-parsing middleware.
 * In Next.js App Router, raw body is available via req.text() — do not call
 * req.json() before the signature check.
 *
 * Local testing:
 *   stripe listen --forward-to localhost:3000/api/billing/webhook
 */

import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { sendUpgradeReceiptEmail, sendPaymentFailedEmail } from "@/lib/email";
import { runWebhookEvent } from "@/lib/webhook-idempotency";
import { getStripeClient } from "@/lib/stripe-client";
import {
  persistStripeInvoiceRecord,
  reconcileStripeInvoiceEvent,
  resolveStripeSubscriptionPriceConfiguration,
  stripeInvoicePeriod,
  stripeResourceId,
  stripeSubscriptionPeriod,
  type SkillOSBillingInterval,
  type SkillOSPaidPlan,
  type StripeInvoiceEventType,
  type StripePlanPriceConfiguration,
} from "@/lib/stripe-invoice-reconciliation";

const MAX_STRIPE_INVOICE_LINE_ITEM_PAGES = 10;
const STRIPE_INVOICE_LINE_ITEM_PAGE_SIZE = 100;

// ── Plan resolution ──────────────────────────────────────────────────────────

function configuredStripePlanPrices(): StripePlanPriceConfiguration[] {
  return [
    { priceId: process.env.STRIPE_PRICE_PRO_MONTHLY, plan: "pro", interval: "monthly" },
    { priceId: process.env.STRIPE_PRICE_PRO_ANNUAL, plan: "pro", interval: "annual" },
    { priceId: process.env.STRIPE_PRICE_TEAM_MONTHLY, plan: "team", interval: "monthly" },
    { priceId: process.env.STRIPE_PRICE_TEAM_ANNUAL, plan: "team", interval: "annual" },
  ];
}

function currentBillingInterval(value: string | null): SkillOSBillingInterval | null {
  return value === "monthly" || value === "annual" ? value : null;
}

function unixSecondsToDate(value: unknown): Date | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
  const date = new Date(value * 1_000);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

async function assertStripeSubscriptionMatchesCurrentOwner(userId: string, subscriptionId: string): Promise<void> {
  const current = await prisma.subscription.findUnique({
    where: { userId },
    select: { paymentProvider: true, paymentSubscriptionId: true, plan: true, status: true },
  });
  if (!current?.paymentProvider || current.paymentProvider === "stripe" && current.paymentSubscriptionId === subscriptionId) return;
  if (current.plan === "free" && current.status === "cancelled") return;
  throw new Error("This Stripe event does not match the account's current billing subscription.");
}

async function resolveStripeSubscriptionOwner(subscription: Stripe.Subscription): Promise<{
  userId: string | null;
  currentPlan: string | null;
  currentBillingInterval: string | null;
}> {
  const persistedSubscription = await prisma.subscription.findFirst({
    where: { paymentProvider: "stripe", paymentSubscriptionId: subscription.id },
    select: { userId: true, plan: true, billingInterval: true },
  });
  const metadataUserId = extractUserId(subscription.metadata);
  if (persistedSubscription && metadataUserId && metadataUserId !== persistedSubscription.userId) {
    throw new Error("Stripe subscription metadata does not match the persisted account owner.");
  }
  return {
    userId: persistedSubscription?.userId ?? metadataUserId,
    currentPlan: persistedSubscription?.plan ?? null,
    currentBillingInterval: persistedSubscription?.billingInterval ?? null,
  };
}

/** Extract the SkillOS Labs Inc user ID from Stripe metadata (subscription or session). */
function extractUserId(metadata: Stripe.Metadata | null): string | null {
  return metadata?.["skillos_user_id"] ?? null;
}

/** Redact sensitive IDs for log correlation without leaking raw customer tokens */
function maskId(id: string | null | undefined): string {
  if (!id) return "none";
  if (id.length <= 8) return "***";
  return `${id.slice(0, 4)}...${id.slice(-4)}`;
}

// ── Event handlers ───────────────────────────────────────────────────────────

async function handleCheckoutComplete(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") {
    console.error("[Webhook] Checkout session completed before payment settlement; entitlement was not changed.\n");
    return;
  }

  const userId = extractUserId(session.metadata);
  if (!userId) {
    console.error(`[Webhook] checkout.session.completed: missing skillos_user_id in metadata\n`);
    throw new Error("Missing skillos_user_id in checkout session metadata");
  }

  const subscriptionId = stripeResourceId(session.subscription);
  if (!subscriptionId) {
    throw new Error("Missing subscription ID in checkout session");
  }

  const stripe = getStripeClient();
  const stripeSubscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (stripeSubscription.status !== "active" && stripeSubscription.status !== "trialing") {
    console.error(`[Webhook] Checkout session subscription is not entitled yet status=${stripeSubscription.status}; entitlement was not changed.\n`);
    return;
  }
  const billingPrice = resolveStripeSubscriptionPriceConfiguration(stripeSubscription, configuredStripePlanPrices());
  if (!billingPrice) throw new Error("Checkout subscription uses an unconfigured Stripe price.");
  const customerId = stripeResourceId(session.customer);
  const subscriptionCustomerId = stripeResourceId(stripeSubscription.customer);
  if (!customerId || customerId !== subscriptionCustomerId) {
    throw new Error("Checkout session customer does not match the retrieved Stripe subscription.");
  }
  const { periodStart, periodEnd } = stripeSubscriptionPeriod(stripeSubscription);
  const { plan, interval } = billingPrice;
  await assertStripeSubscriptionMatchesCurrentOwner(userId, subscriptionId);

  await prisma.subscription.upsert({
    where: { userId },
    create: {
      userId,
      plan,
      status: stripeSubscription.status,
      billingInterval: interval,
      paymentProvider: "stripe",
      paymentCustomerId: customerId,
      paymentSubscriptionId: subscriptionId,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
    },
    update: {
      plan,
      status: stripeSubscription.status,
      billingInterval: interval,
      paymentCustomerId: customerId,
      paymentSubscriptionId: subscriptionId,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
    },
  });

  // Notify the user of their successful upgrade — fire-and-forget.
  prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true },
  }).then((user) => {
    if (user) {
      sendUpgradeReceiptEmail({ email: user.email, name: user.name }, plan).catch((err) =>
        console.error(`[Webhook] Upgrade receipt email error userId=${maskId(userId)}: ${err}\n`)
      );
    }
  }).catch((err) =>
    console.error(`[Webhook] Failed to look up user for upgrade email userId=${maskId(userId)}: ${err}\n`)
  );

  console.error(`[Webhook] checkout.session.completed: userId=${maskId(userId)} plan=${plan}\n`);
}

async function handleSubscriptionUpdated(subscription: Stripe.Subscription) {
  if (subscription.status === "canceled" || subscription.status === "incomplete_expired") {
    await prisma.subscription.updateMany({
      where: { paymentProvider: "stripe", paymentSubscriptionId: subscription.id },
      data: { plan: "free", status: "cancelled", cancelAtPeriodEnd: false },
    });
    return;
  }
  if (subscription.status === "incomplete") {
    // An initial invoice still needs customer action. The later active event
    // will grant access after Stripe confirms settlement.
    return;
  }

  const owner = await resolveStripeSubscriptionOwner(subscription);
  const userId = owner.userId;
  if (!userId) throw new Error("No persisted or metadata account owner matches this Stripe subscription.");

  const configuredPrice = resolveStripeSubscriptionPriceConfiguration(subscription, configuredStripePlanPrices());

  const statusByProvider: Record<string, "active" | "trialing" | "past_due" | "paused"> = {
    active: "active",
    trialing: "trialing",
    past_due: "past_due",
    unpaid: "past_due",
    paused: "paused",
  };
  const status = statusByProvider[subscription.status];
  if (!status) throw new Error(`Unsupported Stripe subscription status: ${subscription.status}`);
  const plan = subscription.status === "unpaid" || subscription.status === "paused"
    ? "free"
    : configuredPrice?.plan ?? (status === "past_due" ? owner.currentPlan : null);
  if (!plan) throw new Error("Subscription uses an unconfigured Stripe price.");
  const interval = configuredPrice?.interval ?? currentBillingInterval(owner.currentBillingInterval) ?? "monthly";
  await assertStripeSubscriptionMatchesCurrentOwner(userId, subscription.id);

  const { periodStart, periodEnd } = stripeSubscriptionPeriod(subscription);
  const customerId = stripeResourceId(subscription.customer);
  if (!customerId) throw new Error("Stripe subscription does not contain a customer ID.");

  await prisma.subscription.upsert({
    where: { userId },
    create: {
      userId,
      plan,
      status,
      billingInterval: interval,
      paymentProvider: "stripe",
      paymentCustomerId: customerId,
      paymentSubscriptionId: subscription.id,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
    },
    update: {
      plan,
      status,
      billingInterval: interval,
      ...(periodStart ? { currentPeriodStart: periodStart } : {}),
      ...(periodEnd ? { currentPeriodEnd: periodEnd } : {}),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
    },
  });

  console.error(`[Webhook] subscription.updated: userId=${maskId(userId)} plan=${plan} status=${status}\n`);
}

async function handleSubscriptionDeleted(subscription: Stripe.Subscription) {
  await prisma.subscription.updateMany({
    where: { paymentProvider: "stripe", paymentSubscriptionId: subscription.id },
    data: { plan: "free", status: "cancelled", cancelAtPeriodEnd: false },
  });

  console.error(`[Webhook] subscription.deleted: subscriptionId=${maskId(subscription.id)} downgraded to free\n`);
}

function handlePaymentFailed(invoice: Stripe.Invoice, userId: string, plan: SkillOSPaidPlan): void {
  const nextAttemptAt = unixSecondsToDate(invoice.next_payment_attempt)?.toISOString() ?? null;
  void prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true },
  }).then((user) => {
    if (!user) return;
    return sendPaymentFailedEmail(
      { email: user.email, name: user.name },
      { plan, nextAttemptAt, portalUrl: null },
    );
  }).catch((error) => {
    console.error("[Webhook] Payment failure notification could not be sent", {
      userId: maskId(userId),
      errorType: error instanceof Error ? error.name : "unknown",
    });
  });
}

async function retrieveAllStripeInvoiceLines(
  stripe: Stripe,
  invoice: Stripe.Invoice,
  subscriptionId: string,
): Promise<Stripe.InvoiceLineItem[]> {
  const lines = [...invoice.lines.data];
  if (stripeInvoicePeriod(lines, subscriptionId) || !invoice.lines.has_more) return lines;

  let hasMore = true;
  let pageCount = 0;
  let lastLineId = lines.at(-1)?.id;
  while (hasMore && pageCount < MAX_STRIPE_INVOICE_LINE_ITEM_PAGES) {
    if (!lastLineId) throw new Error("Stripe invoice line pagination is missing its cursor.");
    const page = await stripe.invoices.listLineItems(invoice.id, {
      limit: STRIPE_INVOICE_LINE_ITEM_PAGE_SIZE,
      starting_after: lastLineId,
    });
    lines.push(...page.data);
    hasMore = page.has_more;
    lastLineId = page.data.at(-1)?.id ?? lastLineId;
    pageCount += 1;
  }
  if (hasMore) throw new Error("Stripe invoice has more line pages than the configured reconciliation bound.");
  return lines;
}

async function handleStripeInvoiceEvent(
  eventInvoice: Stripe.Invoice,
  eventType: StripeInvoiceEventType,
): Promise<void> {
  const stripe = getStripeClient();
  const result = await reconcileStripeInvoiceEvent(eventInvoice, eventType, {
    configuredPrices: configuredStripePlanPrices(),
    provider: {
      retrieveInvoice: (invoiceId) => stripe.invoices.retrieve(invoiceId),
      retrieveSubscription: (subscriptionId) => stripe.subscriptions.retrieve(subscriptionId),
      retrieveLines: (invoice, subscriptionId) => retrieveAllStripeInvoiceLines(stripe, invoice, subscriptionId),
    },
    resolveOwner: resolveStripeSubscriptionOwner,
    assertOwner: assertStripeSubscriptionMatchesCurrentOwner,
    synchronizeSubscription: handleSubscriptionUpdated,
    persistInvoice: persistStripeInvoiceRecord,
    onPaymentFailed: handlePaymentFailed,
  });
  if (result === "ignored_non_subscription_invoice") {
    console.info("[Webhook] Ignoring Stripe invoice without an app subscription", { eventType });
  }
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("[Webhook] STRIPE_WEBHOOK_SECRET not set — rejecting request\n");
    return NextResponse.json({ error: "Webhook not configured", code: "WEBHOOK_NOT_CONFIGURED" }, { status: 503 });
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature header", code: "MISSING_SIGNATURE" }, { status: 400 });
  }

  // CRITICAL: read raw body — do NOT call req.json()
  const rawBody = await req.text();

  let event: Stripe.Event;
  try {
    const stripe = getStripeClient();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.error(`[Webhook] Signature verification failed: ${err}\n`);
    return NextResponse.json({ error: "Invalid signature", code: "INVALID_SIGNATURE" }, { status: 400 });
  }

  let execution;
  try {
    execution = await runWebhookEvent("stripe", event.id, async () => {
      try {
        switch (event.type) {
          case "checkout.session.completed":
            await handleCheckoutComplete(event.data.object as Stripe.Checkout.Session);
            break;

          case "checkout.session.async_payment_succeeded":
            await handleCheckoutComplete(event.data.object as Stripe.Checkout.Session);
            break;

          case "customer.subscription.updated":
            await handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
            break;

          case "customer.subscription.deleted":
            await handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
            break;

          case "invoice.finalized":
          case "invoice.payment_failed":
          case "invoice.paid":
          case "invoice.voided":
          case "invoice.marked_uncollectible":
            await handleStripeInvoiceEvent(event.data.object as Stripe.Invoice, event.type);
            break;

          default:
            console.error(`[Webhook] Ignored event type: ${event.type}\n`);
            return NextResponse.json({ received: true, ignored: true, type: event.type }, { status: 200 });
        }
      } catch (err) {
        const errorName = err instanceof Error ? err.name : typeof err;
        const errorMessage = err instanceof Error ? err.message : String(err);
        console.error(`[Webhook] Handler error for ${event.type} (${errorName}): ${errorMessage}\n`);
        return NextResponse.json(
          { error: "Webhook event processing failed", code: "PROCESSING_FAILED" },
          { status: 500 },
        );
      }

      return NextResponse.json({ received: true, type: event.type }, { status: 200 });
    });
  } catch (error) {
    console.error("[Webhook] Could not claim event in the durable ledger", {
      eventType: event.type,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return NextResponse.json(
      { error: "Webhook event could not be safely claimed. Provider retry is required.", code: "LEDGER_UNAVAILABLE" },
      { status: 503, headers: { "Retry-After": "10" } },
    );
  }

  if (execution.kind === "duplicate") {
    return NextResponse.json({ received: true, deduplicated: true, id: event.id }, { status: 200 });
  }
  if (execution.kind === "in_progress" || execution.kind === "lease_lost") {
    return NextResponse.json(
      { error: "Webhook event is still being processed; provider retry is required.", code: "EVENT_IN_PROGRESS" },
      { status: 503, headers: { "Retry-After": "10" } },
    );
  }
  return execution.response;
}
