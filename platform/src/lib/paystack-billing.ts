/**
 * Paystack entitlement reconciliation.
 *
 * A redirect or webhook signature is insufficient on its own: this module
 * independently verifies the transaction with Paystack and compares it to the
 * immutable local PaymentAttempt before changing a SkillOS Labs Inc subscription.
 */

import { prisma } from "@/lib/prisma";
import {
  getPaystackPlanConfiguration,
  verifyPaystackTransaction,
  type PaystackInterval,
  type PaystackVerifiedTransaction,
} from "@/lib/paystack";
import { addPaystackBillingInterval } from "@/lib/paystack-period";

export class PaystackPaymentVerificationError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = "PaystackPaymentVerificationError";
  }
}

export interface PaystackSettlement {
  userId: string;
  plan: string;
  interval: string;
  amount: number;
  currency: string;
  alreadyVerified: boolean;
}

function subscriptionPeriod(interval: string, verifiedAt: Date): { start: Date; end: Date } {
  if (interval !== "monthly" && interval !== "annual") {
    throw new PaystackPaymentVerificationError("The payment attempt has an unsupported billing interval.", "INVALID_INTERVAL");
  }
  return { start: verifiedAt, end: addPaystackBillingInterval(verifiedAt, interval) };
}

function paidInvoiceData(input: {
  userId: string;
  reference: string;
  plan: string;
  interval: string;
  amount: number;
  currency: string;
  periodStart: Date;
  periodEnd: Date;
}) {
  return {
    userId: input.userId,
    reference: input.reference,
    plan: input.plan,
    interval: input.interval,
    amount: input.amount,
    currency: input.currency,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    subtotal: input.amount,
    tax: null,
    total: input.amount,
    status: "paid",
  };
}

function paymentFailureForProviderStatus(status: string): { code: string; message: string } {
  switch (status.toLowerCase()) {
    case "abandoned":
      return {
        code: "PAYMENT_ABANDONED",
        message: "Paystack recorded this checkout as abandoned. No charge was completed and your SkillOS Labs Inc plan has not changed.",
      };
    case "failed":
    case "reversed":
      return {
        code: "PAYMENT_FAILED",
        message: "Paystack did not complete this payment. Your SkillOS Labs Inc plan has not changed.",
      };
    default:
      return {
        code: "PAYMENT_PENDING",
        message: "Paystack has not settled this payment yet. Your SkillOS Labs Inc plan will update only after server-side verification succeeds.",
      };
  }
}

function metadataUserId(transaction: PaystackVerifiedTransaction): string | null {
  const userId = transaction.metadata.skillos_user_id;
  return typeof userId === "string" && userId.length > 0 ? userId : null;
}

async function markAttemptFailed(paymentAttemptId: string, failureCode: string): Promise<void> {
  await prisma.paymentAttempt.updateMany({
    where: { id: paymentAttemptId, status: { in: ["initialized", "pending"] } },
    data: { status: "failed", failureCode },
  });
}

/**
 * Verifies and settles one known Paystack reference.
 *
 * Throws PaystackPaymentVerificationError when the local attempt is absent or
 * the provider's record does not match it. No subscription state changes on
 * those paths. Concurrent webhook and browser verification is idempotent.
 */
export async function settlePaystackPayment(reference: string): Promise<PaystackSettlement> {
  const paymentAttempt = await prisma.paymentAttempt.findUnique({ where: { reference } });
  if (!paymentAttempt || paymentAttempt.provider !== "paystack") {
    throw new PaystackPaymentVerificationError("No matching Paystack payment attempt exists.", "ATTEMPT_NOT_FOUND");
  }

  if (paymentAttempt.status === "verified") {
    const period = subscriptionPeriod(paymentAttempt.interval, paymentAttempt.verifiedAt ?? paymentAttempt.createdAt);
    const existingInvoice = await prisma.invoice.findUnique({ where: { reference }, select: { userId: true, status: true } });
    if (existingInvoice && existingInvoice.userId !== paymentAttempt.userId) {
      throw new PaystackPaymentVerificationError("The payment reference is already associated with another account.", "INVOICE_OWNER_MISMATCH");
    }
    const invoiceData = paidInvoiceData({
      userId: paymentAttempt.userId,
      reference,
      plan: paymentAttempt.plan,
      interval: paymentAttempt.interval,
      amount: paymentAttempt.expectedAmount,
      currency: paymentAttempt.currency,
      periodStart: period.start,
      periodEnd: period.end,
    });
    await prisma.invoice.upsert({
      where: { reference },
      create: invoiceData,
      update: existingInvoice?.status === "refunded" ? {} : invoiceData,
    });
    return { userId: paymentAttempt.userId, plan: paymentAttempt.plan, interval: paymentAttempt.interval, amount: paymentAttempt.expectedAmount, currency: paymentAttempt.currency, alreadyVerified: true };
  }

  const transaction = await verifyPaystackTransaction(reference);
  const expectedUserId = paymentAttempt.userId;
  const transactionUserId = metadataUserId(transaction);
  const amountMatches = transaction.amount === paymentAttempt.expectedAmount;
  const currencyMatches = transaction.currency.toUpperCase() === paymentAttempt.currency;
  const referenceMatches = transaction.reference === paymentAttempt.reference;
  const userMatches = transactionUserId === expectedUserId;
  const attemptMetadataMatches = transaction.metadata.payment_attempt_id === paymentAttempt.id;
  const planMetadataMatches = transaction.metadata.plan === paymentAttempt.plan;
  const intervalMetadataMatches = transaction.metadata.interval === paymentAttempt.interval;

  if (transaction.status !== "success") {
    const paymentFailure = paymentFailureForProviderStatus(transaction.status);
    // A terminal failure must not hold the checkout lock. Non-terminal states
    // stay pending so the signed charge.success webhook can reconcile them.
    if (paymentFailure.code === "PAYMENT_PENDING") {
      await prisma.paymentAttempt.updateMany({
        where: { id: paymentAttempt.id, status: "initialized" },
        data: { status: "pending" },
      });
    } else {
      await markAttemptFailed(paymentAttempt.id, paymentFailure.code.toLowerCase());
    }
    throw new PaystackPaymentVerificationError(paymentFailure.message, paymentFailure.code);
  }

  if (!amountMatches || !currencyMatches || !referenceMatches || !userMatches ||
      !attemptMetadataMatches || !planMetadataMatches || !intervalMetadataMatches) {
    const failureCode = !amountMatches
      ? "amount_mismatch"
      : !currencyMatches
        ? "currency_mismatch"
        : !referenceMatches
          ? "reference_mismatch"
          : !userMatches
            ? "metadata_user_mismatch"
            : !attemptMetadataMatches
              ? "metadata_attempt_mismatch"
              : !planMetadataMatches
                ? "metadata_plan_mismatch"
                : "metadata_interval_mismatch";
    await markAttemptFailed(paymentAttempt.id, failureCode);
    throw new PaystackPaymentVerificationError("The Paystack transaction could not be verified for this payment attempt.", failureCode);
  }

  const settlement = await prisma.$transaction(async (transactionClient) => {
    const verifiedAt = transaction.paidAt ?? new Date();
    const period = subscriptionPeriod(paymentAttempt.interval, verifiedAt);
    const claimedAttempt = await transactionClient.paymentAttempt.updateMany({
      where: { id: paymentAttempt.id, status: { in: ["initialized", "pending"] } },
      data: {
        status: "verified",
        providerTransactionId: transaction.id,
        providerCustomerId: transaction.customerCode,
        providerSubscriptionId: transaction.subscriptionCode,
        verifiedAt,
        failureCode: null,
      },
    });

    if (claimedAttempt.count === 0) {
      const latestAttempt = await transactionClient.paymentAttempt.findUniqueOrThrow({ where: { id: paymentAttempt.id } });
      if (latestAttempt.status === "verified") {
        return { userId: latestAttempt.userId, plan: latestAttempt.plan, interval: latestAttempt.interval, amount: latestAttempt.expectedAmount, currency: latestAttempt.currency, alreadyVerified: true };
      }
      throw new PaystackPaymentVerificationError("Payment attempt is no longer eligible for settlement.", "ATTEMPT_NOT_SETTLEABLE");
    }

    await transactionClient.subscription.upsert({
      where: { userId: paymentAttempt.userId },
      create: {
        userId: paymentAttempt.userId,
        plan: paymentAttempt.plan,
        status: "active",
        paymentProvider: "paystack",
        paymentCustomerId: transaction.customerCode,
        paymentSubscriptionId: transaction.subscriptionCode ?? transaction.reference,
        billingInterval: paymentAttempt.interval,
        currentPeriodStart: period.start,
        currentPeriodEnd: period.end,
        cancelAtPeriodEnd: false,
      },
      update: {
        plan: paymentAttempt.plan,
        status: "active",
        paymentProvider: "paystack",
        paymentCustomerId: transaction.customerCode,
        paymentSubscriptionId: transaction.subscriptionCode ?? transaction.reference,
        billingInterval: paymentAttempt.interval,
        currentPeriodStart: period.start,
        currentPeriodEnd: period.end,
        cancelAtPeriodEnd: false,
      },
    });

    await transactionClient.invoice.create({
      data: paidInvoiceData({
        userId: paymentAttempt.userId,
        reference,
        plan: paymentAttempt.plan,
        interval: paymentAttempt.interval,
        amount: paymentAttempt.expectedAmount,
        currency: paymentAttempt.currency,
        periodStart: period.start,
        periodEnd: period.end,
      }),
    });

    return { userId: paymentAttempt.userId, plan: paymentAttempt.plan, interval: paymentAttempt.interval, amount: paymentAttempt.expectedAmount, currency: paymentAttempt.currency, alreadyVerified: false };
  });

  return settlement;
}

export interface PaystackRecurringSettlement extends PaystackSettlement {
  alreadyProcessed: boolean;
}

interface PaystackRecurringSubscription {
  userId: string;
  plan: string;
  billingInterval: string;
  paymentCustomerId: string | null;
  currentPeriodEnd: Date | null;
}

function isPaystackPlan(plan: string): plan is "pro" | "team" {
  return plan === "pro" || plan === "team";
}

function isPaystackInterval(interval: string): interval is PaystackInterval {
  return interval === "monthly" || interval === "annual";
}

function isUniqueConstraintError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error &&
    (error as { code?: unknown }).code === "P2002");
}

/** Fail closed unless Paystack's verified transaction matches the exact local renewal. */
export function validatePaystackRecurringTransaction(
  transaction: PaystackVerifiedTransaction,
  expected: {
    reference: string;
    subscriptionCode: string;
    customerCode: string;
    amount: number;
    currency: string;
  },
): void {
  if (transaction.status !== "success") {
    const failure = paymentFailureForProviderStatus(transaction.status);
    throw new PaystackPaymentVerificationError(failure.message, failure.code);
  }
  if (transaction.reference !== expected.reference || transaction.subscriptionCode !== expected.subscriptionCode) {
    throw new PaystackPaymentVerificationError("The verified Paystack transaction does not belong to this subscription event.", "SUBSCRIPTION_MISMATCH");
  }
  if (transaction.customerCode !== expected.customerCode) {
    throw new PaystackPaymentVerificationError("The verified Paystack customer does not match the local subscription owner.", "CUSTOMER_MISMATCH");
  }
  if (transaction.amount !== expected.amount || transaction.currency.toUpperCase() !== expected.currency) {
    throw new PaystackPaymentVerificationError("The verified Paystack renewal amount or currency does not match the subscribed plan.", "AMOUNT_OR_CURRENCY_MISMATCH");
  }
}

/**
 * Verifies and applies a Paystack-managed renewal that has no local checkout
 * attempt. The provider transaction, local subscription owner, customer,
 * plan amount and currency must all agree before a paid invoice or entitlement
 * period is written.
 */
export async function settlePaystackRecurringPayment(
  reference: string,
  expectedSubscriptionCode: string,
): Promise<PaystackRecurringSettlement> {
  if (!/^SUB_[A-Za-z0-9]+$/.test(expectedSubscriptionCode)) {
    throw new PaystackPaymentVerificationError("The recurring subscription code is invalid.", "INVALID_SUBSCRIPTION_CODE");
  }

  const existingInvoice = await prisma.invoice.findUnique({
    where: { reference },
    select: { userId: true, status: true, plan: true, interval: true, amount: true, currency: true },
  });
  if (existingInvoice && (existingInvoice.status === "paid" || existingInvoice.status === "refunded")) {
    return {
      userId: existingInvoice.userId,
      plan: existingInvoice.plan,
      interval: existingInvoice.interval,
      amount: existingInvoice.amount,
      currency: existingInvoice.currency,
      alreadyVerified: true,
      alreadyProcessed: true,
    };
  }

  const transaction = await verifyPaystackTransaction(reference);

  const subscription = await prisma.subscription.findFirst({
    where: { paymentProvider: "paystack", paymentSubscriptionId: expectedSubscriptionCode },
    select: { userId: true, plan: true, billingInterval: true, paymentCustomerId: true, currentPeriodEnd: true },
  }) as PaystackRecurringSubscription | null;
  if (!subscription || !isPaystackPlan(subscription.plan) || !isPaystackInterval(subscription.billingInterval)) {
    throw new PaystackPaymentVerificationError("No matching paid SkillOS subscription exists for this Paystack renewal.", "SUBSCRIPTION_NOT_FOUND");
  }
  if (!subscription.paymentCustomerId) {
    throw new PaystackPaymentVerificationError("The local subscription has no Paystack customer identity for renewal verification.", "CUSTOMER_MISMATCH");
  }

  const configuredPlan = getPaystackPlanConfiguration(subscription.plan, subscription.billingInterval);
  validatePaystackRecurringTransaction(transaction, {
    reference,
    subscriptionCode: expectedSubscriptionCode,
    customerCode: subscription.paymentCustomerId,
    amount: configuredPlan.expectedAmount,
    currency: configuredPlan.currency,
  });
  if (existingInvoice && existingInvoice.userId !== subscription.userId) {
    throw new PaystackPaymentVerificationError("The payment reference is already associated with another account.", "INVOICE_OWNER_MISMATCH");
  }

  const paymentTime = transaction.paidAt ?? new Date();
  const periodStart = subscription.currentPeriodEnd && subscription.currentPeriodEnd > paymentTime
    ? subscription.currentPeriodEnd
    : paymentTime;
  const periodEnd = addPaystackBillingInterval(periodStart, subscription.billingInterval);

  try {
    const result = await prisma.$transaction(async (transactionClient) => {
      const persistedInvoice = await transactionClient.invoice.findUnique({
        where: { reference },
        select: { userId: true, status: true, plan: true, interval: true, amount: true, currency: true },
      });
      if (persistedInvoice && (persistedInvoice.status === "paid" || persistedInvoice.status === "refunded")) {
        if (persistedInvoice.userId !== subscription.userId) {
          throw new PaystackPaymentVerificationError("The payment reference is already associated with another account.", "INVOICE_OWNER_MISMATCH");
        }
        return { alreadyProcessed: true, invoice: persistedInvoice };
      }

      const invoiceData = paidInvoiceData({
        userId: subscription.userId,
        reference,
        plan: subscription.plan,
        interval: subscription.billingInterval,
        amount: transaction.amount,
        currency: transaction.currency,
        periodStart,
        periodEnd,
      });
      if (persistedInvoice) {
        await transactionClient.invoice.update({ where: { reference }, data: invoiceData });
      } else {
        await transactionClient.invoice.create({ data: invoiceData });
      }

      const updatedSubscription = await transactionClient.subscription.updateMany({
        where: {
          userId: subscription.userId,
          paymentProvider: "paystack",
          paymentSubscriptionId: expectedSubscriptionCode,
          plan: subscription.plan,
          billingInterval: subscription.billingInterval,
          currentPeriodEnd: subscription.currentPeriodEnd,
        },
        data: {
          status: "active",
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
        },
      });
      if (updatedSubscription.count !== 1) {
        throw new Error("Paystack renewal lost the subscription period compare-and-swap; provider retry is required.");
      }
      return { alreadyProcessed: false, invoice: invoiceData };
    });

    return {
      userId: subscription.userId,
      plan: subscription.plan,
      interval: subscription.billingInterval,
      amount: transaction.amount,
      currency: transaction.currency,
      alreadyVerified: false,
      alreadyProcessed: result.alreadyProcessed,
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const racedInvoice = await prisma.invoice.findUnique({
        where: { reference },
        select: { userId: true, status: true, plan: true, interval: true, amount: true, currency: true },
      });
      if (racedInvoice?.userId === subscription.userId && (racedInvoice.status === "paid" || racedInvoice.status === "refunded")) {
        return {
          userId: racedInvoice.userId,
          plan: racedInvoice.plan,
          interval: racedInvoice.interval,
          amount: racedInvoice.amount,
          currency: racedInvoice.currency,
          alreadyVerified: true,
          alreadyProcessed: true,
        };
      }
      if (racedInvoice?.userId === subscription.userId && racedInvoice.status === "issued") {
        return settlePaystackRecurringPayment(reference, expectedSubscriptionCode);
      }
    }
    throw error;
  }
}
