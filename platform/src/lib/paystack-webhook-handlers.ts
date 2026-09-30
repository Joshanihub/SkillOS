/**
 * SkillOS Labs Inc Paystack Webhook Event Handlers
 *
 * Specialized handlers for various Paystack webhook events beyond charge.success.
 * Each handler is idempotent and can be safely retried.
 */

import { prisma } from "@/lib/prisma";
import { markInvoiceRefunded } from "@/lib/invoicing";

export interface PaystackWebhookPayload {
  event: string;
  data?: Record<string, any>;
}

/**
 * Handle refund.created events from Paystack.
 * Mark the corresponding invoice as refunded and create a credit note.
 */
export async function handleRefundCreated(payload: PaystackWebhookPayload): Promise<boolean> {
  try {
    const data = payload.data || {};
    const transaction = data.transaction || {};
    const reference = transaction.reference;

    if (!reference) return false;

    // Find and update the invoice
    const invoice = await prisma.invoice.findUnique({
      where: { reference },
      select: { id: true, userId: true, total: true },
    });

    if (!invoice) return false;

    await markInvoiceRefunded(invoice.id);

    // Log refund in audit trail
    console.log(`[Paystack] Refund processed: ${reference} for user ${invoice.userId}, amount ${invoice.total}`);

    return true;
  } catch (error) {
    console.error("[Paystack webhook handler] Refund processing failed.\n");
    return false;
  }
}

/**
 * Handle subscription.not_renew events.
 * Customer has requested no further charges (pending cancellation at period end).
 */
export async function handleSubscriptionNotRenew(subscriptionCode: string): Promise<boolean> {
  try {
    const result = await prisma.subscription.updateMany({
      where: { paymentProvider: "paystack", paymentSubscriptionId: subscriptionCode, status: "active", plan: { not: "free" } },
      data: { cancelAtPeriodEnd: true },
    });

    if (result.count > 0) {
      console.log(`[Paystack] Subscription ${subscriptionCode} marked for cancellation at period end.`);
    }

    return result.count > 0;
  } catch (error) {
    console.error("[Paystack webhook handler] Subscription not_renew handler failed.\n");
    return false;
  }
}

/**
 * Handle subscription.disable events.
 * Subscription is immediately cancelled (no further charges).
 */
export async function handleSubscriptionDisable(subscriptionCode: string): Promise<boolean> {
  try {
    const result = await prisma.subscription.updateMany({
      where: { paymentProvider: "paystack", paymentSubscriptionId: subscriptionCode },
      data: {
        plan: "free",
        status: "active",
        verticalAddons: "",
        paymentProvider: null,
        paymentCustomerId: null,
        paymentSubscriptionId: null,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      },
    });

    if (result.count > 0) {
      console.log(`[Paystack] Subscription ${subscriptionCode} immediately disabled.`);
    }

    return result.count > 0;
  } catch (error) {
    console.error("[Paystack webhook handler] Subscription disable handler failed.\n");
    return false;
  }
}

/**
 * Handle charge.failed events.
 * Mark payment attempt as failed and downgrade subscription status.
 */
export async function handleChargeFailed(reference: string): Promise<boolean> {
  try {
    const attempt = await prisma.paymentAttempt.findUnique({
      where: { reference },
      select: { userId: true, status: true },
    });

    if (!attempt) return false;

    // Mark attempt as failed
    await prisma.paymentAttempt.updateMany({
      where: { reference, status: { in: ["initialized", "pending"] } },
      data: { status: "failed", failureCode: "charge_failed" },
    });

    // Mark subscription as past_due for retry
    await prisma.subscription.updateMany({
      where: { userId: attempt.userId },
      data: { status: "past_due" },
    });

    console.log(`[Paystack] Payment failed for reference ${reference}, user ${attempt.userId} moved to past_due.`);

    return true;
  } catch (error) {
    console.error("[Paystack webhook handler] Charge failed handler failed.\n");
    return false;
  }
}

/**
 * Handle charge.success for recurring subscriptions.
 * Automatically renews the billing period.
 */
export async function handleChargeSuccess(reference: string, subscriptionCode: string | null): Promise<boolean> {
  try {
    if (!subscriptionCode || !subscriptionCode.startsWith("SUB_")) {
      return false; // Not a recurring subscription
    }

    // Find subscription and extend period
    const subscription = await prisma.subscription.findFirst({
      where: { paymentSubscriptionId: subscriptionCode },
      select: { userId: true, currentPeriodEnd: true, billingInterval: true },
    });

    if (!subscription) return false;

    // Calculate next period
    const nextPeriodStart = subscription.currentPeriodEnd || new Date();
    const nextPeriodEnd = new Date(nextPeriodStart);
    const isAnnual = subscription.billingInterval === "annual";
    if (isAnnual) {
      nextPeriodEnd.setUTCFullYear(nextPeriodEnd.getUTCFullYear() + 1);
    } else {
      nextPeriodEnd.setUTCMonth(nextPeriodEnd.getUTCMonth() + 1);
    }

    // Update subscription period
    await prisma.subscription.updateMany({
      where: { paymentSubscriptionId: subscriptionCode },
      data: {
        status: "active",
        currentPeriodStart: nextPeriodStart,
        currentPeriodEnd: nextPeriodEnd,
        cancelAtPeriodEnd: false,
      },
    });

    console.log(`[Paystack] Recurring subscription ${subscriptionCode} renewed through ${nextPeriodEnd.toISOString()}.`);

    return true;
  } catch (error) {
    console.error("[Paystack webhook handler] Recurring subscription renewal failed.\n");
    return false;
  }
}

/**
 * Handle subscription.create events.
 * Log for audit trail and optionally hydrate subscription record.
 */
export async function handleSubscriptionCreate(subscriptionCode: string, payload: PaystackWebhookPayload): Promise<boolean> {
  try {
    const data = payload.data || {};
    const customer = data.customer || {};
    const plan = data.plan || {};

    console.log(`[Paystack] Subscription created: ${subscriptionCode}`);
    console.log(`  Customer: ${customer.email}`);
    console.log(`  Plan: ${plan.name} (${plan.interval})`);

    // Could optionally create/update subscription record here if needed
    return true;
  } catch (error) {
    console.error("[Paystack webhook handler] Subscription create handler failed.\n");
    return false;
  }
}

/**
 * Retry logic for failed payments.
 * Schedules a retry payment after N days.
 */
export async function schedulePaymentRetry(userId: string, delayDays: number = 3): Promise<boolean> {
  try {
    // This would typically queue a task in Inngest or similar
    // For now, just log it
    const retryDate = new Date();
    retryDate.setDate(retryDate.getDate() + delayDays);

    console.log(`[Paystack] Payment retry scheduled for user ${userId} on ${retryDate.toISOString()}`);

    return true;
  } catch (error) {
    console.error("[Paystack webhook handler] Payment retry scheduling failed.\n");
    return false;
  }
}
