/**
 * SkillOS Labs Inc Paystack Webhook Event Handlers
 *
 * Specialized handlers for various Paystack webhook events beyond charge.success.
 * Each handler is idempotent and can be safely retried.
 */

import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { parseProcessedPaystackRefund, type ProcessedPaystackRefund } from "@/lib/paystack-refund-event";
import { calculateProcessedRefundState } from "@/lib/paystack-refund-accounting";

export interface PaystackWebhookPayload {
  event: string;
  data?: Record<string, any>;
}

function isUniqueConstraintError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error &&
    (error as { code?: unknown }).code === "P2002");
}

function sameRefundRecord(
  existing: { transactionReference: string; invoiceId: string; amount: number; currency: string },
  refund: ProcessedPaystackRefund,
  invoiceId: string,
): boolean {
  return existing.transactionReference === refund.transactionReference &&
    existing.invoiceId === invoiceId &&
    existing.amount === refund.amount &&
    existing.currency === refund.currency;
}

/**
 * Apply only a provider-confirmed processed refund. Refund references are
 * unique, and invoice row locking prevents concurrent partial refunds from
 * losing an amount or marking the invoice fully refunded too early.
 */
export async function handleRefundProcessed(payload: PaystackWebhookPayload): Promise<boolean> {
  const refund = parseProcessedPaystackRefund(payload);
  if (!refund) return false;

  const invoice = await prisma.invoice.findUnique({
    where: { reference: refund.transactionReference },
    select: { id: true, total: true, currency: true, status: true },
  });
  if (!invoice) {
    throw new Error("Processed Paystack refund has no matching SkillOS invoice yet; provider retry is required.");
  }

  const existingRefund = await prisma.paystackRefund.findUnique({
    where: { refundReference: refund.refundReference },
    select: { transactionReference: true, invoiceId: true, amount: true, currency: true },
  });
  if (existingRefund) {
    if (!sameRefundRecord(existingRefund, refund, invoice.id)) {
      throw new Error("Paystack reused a refund reference with conflicting invoice or amount data.");
    }
    return true;
  }
  if (invoice.status !== "paid" && invoice.status !== "partially_refunded") {
    throw new Error("Paystack processed a refund for an invoice that is not in a refundable settled state.");
  }
  if (invoice.currency.toUpperCase() !== refund.currency) {
    throw new Error("Paystack refund currency does not match the invoice currency.");
  }

  try {
    await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw(Prisma.sql`SELECT "id" FROM "Invoice" WHERE "id" = ${invoice.id} FOR UPDATE`);
      const lockedInvoice = await transaction.invoice.findUniqueOrThrow({
        where: { id: invoice.id },
        select: { id: true, total: true, currency: true, status: true },
      });
      const concurrentRefund = await transaction.paystackRefund.findUnique({
        where: { refundReference: refund.refundReference },
        select: { transactionReference: true, invoiceId: true, amount: true, currency: true },
      });
      if (concurrentRefund) {
        if (!sameRefundRecord(concurrentRefund, refund, lockedInvoice.id)) {
          throw new Error("Paystack reused a refund reference with conflicting invoice or amount data.");
        }
        return;
      }
      if (lockedInvoice.currency.toUpperCase() !== refund.currency ||
          (lockedInvoice.status !== "paid" && lockedInvoice.status !== "partially_refunded")) {
        throw new Error("Invoice state or currency changed before refund reconciliation.");
      }

      const priorRefunds = await transaction.paystackRefund.aggregate({
        where: { invoiceId: lockedInvoice.id },
        _sum: { amount: true },
      });
      const refundState = calculateProcessedRefundState(
        lockedInvoice.total,
        priorRefunds._sum.amount ?? 0,
        refund.amount,
      );

      await transaction.paystackRefund.create({
        data: {
          refundReference: refund.refundReference,
          transactionReference: refund.transactionReference,
          invoiceId: lockedInvoice.id,
          amount: refund.amount,
          currency: refund.currency,
          status: "processed",
          providerProcessedAt: refund.providerProcessedAt,
        },
      });
      await transaction.invoice.update({
        where: { id: lockedInvoice.id },
        data: { status: refundState.status },
      });
    });
    return true;
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    const racedRefund = await prisma.paystackRefund.findUnique({
      where: { refundReference: refund.refundReference },
      select: { transactionReference: true, invoiceId: true, amount: true, currency: true },
    });
    if (racedRefund && sameRefundRecord(racedRefund, refund, invoice.id)) return true;
    throw error;
  }
}

/** @deprecated Use handleRefundProcessed; refund.created is not a Paystack event. */
export const handleRefundCreated = handleRefundProcessed;


/**
 * Handle subscription.not_renew events.
 * Customer has requested no further charges (pending cancellation at period end).
 */
export async function handleSubscriptionNotRenew(subscriptionCode: string): Promise<boolean> {
  const result = await prisma.subscription.updateMany({
    where: { paymentProvider: "paystack", paymentSubscriptionId: subscriptionCode, status: { in: ["active", "past_due"] }, plan: { not: "free" } },
    data: { cancelAtPeriodEnd: true },
  });

  if (result.count > 0) {
    console.log(`[Paystack] Subscription ${subscriptionCode} marked for cancellation at period end.`);
  }

  return result.count > 0;
}

/**
 * Handle subscription.disable events.
 * Subscription is immediately cancelled (no further charges).
 */
export async function handleSubscriptionDisable(subscriptionCode: string): Promise<boolean> {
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
}

/**
 * Handle charge.failed events.
 * Mark payment attempt as failed and downgrade subscription status.
 */
export async function handleChargeFailed(reference: string): Promise<boolean> {
  const attempt = await prisma.paymentAttempt.findUnique({
    where: { reference },
    select: { id: true, userId: true, status: true, providerSubscriptionId: true },
  });

  if (!attempt) return false;
  if (attempt.status === "failed") return true;
  if (attempt.status !== "initialized" && attempt.status !== "pending") return false;

  const failedAttempt = await prisma.paymentAttempt.updateMany({
    where: { id: attempt.id, status: { in: ["initialized", "pending"] } },
    data: { status: "failed", failureCode: "charge_failed" },
  });

  if (failedAttempt.count === 0) {
    const latestAttempt = await prisma.paymentAttempt.findUnique({
      where: { id: attempt.id },
      select: { status: true },
    });
    return latestAttempt?.status === "failed";
  }

  if (attempt.providerSubscriptionId?.startsWith("SUB_")) {
    await prisma.subscription.updateMany({
      where: {
        userId: attempt.userId,
        paymentProvider: "paystack",
        paymentSubscriptionId: attempt.providerSubscriptionId,
        plan: { not: "free" },
      },
      data: { status: "past_due" },
    });
  }

  return true;
}

/**
 * Mark a locally matched subscription past due after Paystack reports a failed
 * recurring invoice. Unknown or already-cancelled subscriptions are not
 * mutated; database failures propagate so the provider can retry.
 */
export async function handleInvoicePaymentFailed(subscriptionCode: string): Promise<{ userId: string; plan: string } | null> {
  const subscription = await prisma.subscription.findFirst({
    where: { paymentProvider: "paystack", paymentSubscriptionId: subscriptionCode, plan: { not: "free" } },
    select: { id: true, userId: true, plan: true, status: true },
  });
  if (!subscription || subscription.status === "cancelled") return null;
  if (subscription.status === "past_due") return { userId: subscription.userId, plan: subscription.plan };

  const updated = await prisma.subscription.updateMany({
    where: { id: subscription.id, status: subscription.status },
    data: { status: "past_due" },
  });
  return updated.count === 1 ? { userId: subscription.userId, plan: subscription.plan } : null;
}

/**
 * subscription.create is an observation, not proof that a matching local
 * checkout should receive entitlements. charge.success performs provider
 * verification and settlement against the immutable local PaymentAttempt.
 */
export async function handleSubscriptionCreate(subscriptionCode: string): Promise<void> {
  if (!/^SUB_[A-Za-z0-9]+$/.test(subscriptionCode)) {
    throw new Error("Paystack subscription.create contained an invalid subscription code.");
  }
}
