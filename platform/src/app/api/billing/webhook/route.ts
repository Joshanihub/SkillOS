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
 *   invoice.payment_failed          → set status past_due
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
import { redisSetNx } from "@/lib/redis-client";

/**
 * Idempotency window for Stripe webhook events.
 * Stripe retries events for up to 3 days; 24 h covers the common retry window
 * and keeps the Redis key store bounded.
 */
const WEBHOOK_IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

// ── Plan resolution ──────────────────────────────────────────────────────────

/** Map a Stripe price ID to a SkillOS Labs Inc plan name. */
function planFromPriceId(priceId: string | null | undefined): string | null {
  if (!priceId) return null;
  const proMonthly = process.env.STRIPE_PRICE_PRO_MONTHLY;
  const proAnnual = process.env.STRIPE_PRICE_PRO_ANNUAL;
  const teamMonthly = process.env.STRIPE_PRICE_TEAM_MONTHLY;
  const teamAnnual = process.env.STRIPE_PRICE_TEAM_ANNUAL;

  if (priceId === proMonthly || priceId === proAnnual) return "pro";
  if (priceId === teamMonthly || priceId === teamAnnual) return "team";
  return null;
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

// ── Stripe singleton ─────────────────────────────────────────────────────────

function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set.");
  return new Stripe(key, { apiVersion: "2026-08-26.dahlia" });
}

// ── Event handlers ───────────────────────────────────────────────────────────

async function handleCheckoutComplete(session: Stripe.Checkout.Session) {
  const userId = extractUserId(session.metadata);
  if (!userId) {
    console.error(`[Webhook] checkout.session.completed: missing skillos_user_id in metadata\n`);
    throw new Error("Missing skillos_user_id in checkout session metadata");
  }

  const subscriptionId = session.subscription as string | null;
  if (!subscriptionId) {
    throw new Error("Missing subscription ID in checkout session");
  }

  const stripe = getStripe();
  const stripeSubscription = await stripe.subscriptions.retrieve(subscriptionId);
  const priceId = stripeSubscription.items.data[0]?.price?.id;
  const plan = planFromPriceId(priceId) ?? "pro";

  const stripeSubAny = stripeSubscription as any;
  const periodStart = stripeSubAny.current_period_start
    ? new Date(stripeSubAny.current_period_start * 1000)
    : null;
  const periodEnd = stripeSubAny.current_period_end
    ? new Date(stripeSubAny.current_period_end * 1000)
    : null;

  await prisma.subscription.upsert({
    where: { userId },
    create: {
      userId,
      plan,
      status: "active",
      paymentProvider: "stripe",
      paymentCustomerId: session.customer as string,
      paymentSubscriptionId: subscriptionId,
      currentPeriodStart: periodStart ?? undefined,
      currentPeriodEnd: periodEnd ?? undefined,
    },
    update: {
      plan,
      status: "active",
      paymentCustomerId: session.customer as string,
      paymentSubscriptionId: subscriptionId,
      currentPeriodStart: periodStart ?? undefined,
      currentPeriodEnd: periodEnd ?? undefined,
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
  const userId = extractUserId(subscription.metadata);
  if (!userId) {
    throw new Error("Missing skillos_user_id in subscription metadata");
  }

  const priceId = subscription.items.data[0]?.price?.id;
  const plan = planFromPriceId(priceId) ?? "pro";
  const status = subscription.status === "active" ? "active"
    : subscription.status === "trialing" ? "trialing"
      : subscription.status === "past_due" ? "past_due"
        : "active";

  await prisma.subscription.upsert({
    where: { userId },
    create: {
      userId,
      plan,
      status,
      paymentProvider: "stripe",
      paymentCustomerId: subscription.customer as string,
      paymentSubscriptionId: subscription.id,
      currentPeriodStart: new Date((subscription as any).current_period_start * 1000),
      currentPeriodEnd: new Date((subscription as any).current_period_end * 1000),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
    },
    update: {
      plan,
      status,
      currentPeriodStart: new Date((subscription as any).current_period_start * 1000),
      currentPeriodEnd: new Date((subscription as any).current_period_end * 1000),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
    },
  });

  console.error(`[Webhook] subscription.updated: userId=${maskId(userId)} plan=${plan} status=${status}\n`);
}

async function handleSubscriptionDeleted(subscription: Stripe.Subscription) {
  const userId = extractUserId(subscription.metadata);
  if (!userId) {
    throw new Error("Missing skillos_user_id in subscription metadata");
  }

  await prisma.subscription.update({
    where: { userId },
    data: { plan: "free", status: "cancelled", cancelAtPeriodEnd: false },
  });

  console.error(`[Webhook] subscription.deleted: userId=${maskId(userId)} downgraded to free\n`);
}

async function handlePaymentFailed(invoice: Stripe.Invoice) {
  const customerId = invoice.customer as string | null;
  if (!customerId) return;

  await prisma.subscription.updateMany({
    where: { paymentCustomerId: customerId },
    data: { status: "past_due" },
  });

  // Dunning email — look up user and send payment-failed notification.
  // Fire-and-forget: a transient email failure must NOT cause the webhook to
  // return 500 (which would trigger Stripe retries for a successfully-processed event).
  prisma.subscription.findFirst({
    where: { paymentCustomerId: customerId },
    select: { userId: true, plan: true },
  }).then((sub) => {
    if (!sub) return;
    return prisma.user.findUnique({
      where: { id: sub.userId },
      select: { email: true, name: true },
    }).then((user) => {
      if (user) {
        const invoiceAny = invoice as any;
        const nextAttemptTs: number | null = invoiceAny.next_payment_attempt ?? null;
        sendPaymentFailedEmail(
          { email: user.email, name: user.name },
          {
            plan: sub.plan ?? "pro",
            nextAttemptAt: nextAttemptTs ? new Date(nextAttemptTs * 1000).toISOString() : null,
            portalUrl: null, // Portal URL requires an API call; omit to keep handler fast
          },
        ).catch((err) =>
          console.error(`[Webhook] Dunning email error customerId=${maskId(customerId)}: ${err}\n`)
        );
      }
    });
  }).catch((err) =>
    console.error(`[Webhook] Failed to look up user for dunning email customerId=${maskId(customerId)}: ${err}\n`)
  );

  console.error(`[Webhook] invoice.payment_failed: customerId=${maskId(customerId)}\n`);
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
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.error(`[Webhook] Signature verification failed: ${err}\n`);
    return NextResponse.json({ error: "Invalid signature", code: "INVALID_SIGNATURE" }, { status: 400 });
  }

  // ── Idempotency guard ─────────────────────────────────────────────────────
  // Stripe provides a unique event ID per delivery. We use SET NX to ensure
  // each event is processed exactly once within a 24-hour window.
  // Falls back to allow-through when Redis is not configured (fail open).
  const isNewEvent = await redisSetNx(
    `stripe:wh:${event.id}`,
    "1",
    WEBHOOK_IDEMPOTENCY_TTL_SECONDS,
  );
  if (!isNewEvent) {
    // Already processed — return 200 so Stripe stops retrying
    return NextResponse.json({ received: true, deduplicated: true, id: event.id }, { status: 200 });
  }

  // Database-backed idempotency fallback: when Redis is unconfigured, the
  // SET NX above returns true (fail-open) for every delivery. The unique
  // constraint on (provider, eventId) in WebhookEventLedger provides a
  // transactional second line of defence, preventing duplicate processing
  // even without Redis.
  try {
    await prisma.webhookEventLedger.create({
      data: { provider: "stripe", eventId: event.id },
    });
  } catch (err: unknown) {
    // Prisma unique constraint violation (P2002) → duplicate delivery
    if (err && typeof err === "object" && (err as { code?: string }).code === "P2002") {
      return NextResponse.json({ received: true, deduplicated: true, id: event.id }, { status: 200 });
    }
    // Any other DB error: log and allow through rather than blocking payment events
    console.error(`[Webhook] WebhookEventLedger insert failed for ${event.id}: ${err}\n`);
  }
  // ─────────────────────────────────────────────────────────────────────────

  try {
    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutComplete(event.data.object as Stripe.Checkout.Session);
        break;

      case "customer.subscription.updated":
        await handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
        break;

      case "customer.subscription.deleted":
        await handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
        break;

      case "invoice.payment_failed":
        await handlePaymentFailed(event.data.object as Stripe.Invoice);
        break;

      default:
        // Acknowledged but intentionally ignored event type — return 200 so Stripe does not retry
        console.error(`[Webhook] Ignored event type: ${event.type}\n`);
        return NextResponse.json({ received: true, ignored: true, type: event.type }, { status: 200 });
    }
  } catch (err) {
    const errorName = err instanceof Error ? err.name : typeof err;
    const errorMessage = err instanceof Error ? err.message : String(err);
    console.error(`[Webhook] Handler error for ${event.type} (${errorName}): ${errorMessage}\n`);
    return NextResponse.json(
      { error: "Webhook event processing failed", code: "PROCESSING_FAILED" },
      { status: 500 }
    );
  }

  return NextResponse.json({ received: true, type: event.type }, { status: 200 });
}
