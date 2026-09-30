/**
 * Paystack entitlement reconciliation.
 *
 * A redirect or webhook signature is insufficient on its own: this module
 * independently verifies the transaction with Paystack and compares it to the
 * immutable local PaymentAttempt before changing a SkillOS Labs Inc subscription.
 */

import { prisma } from "@/lib/prisma";
import { verifyPaystackTransaction, type PaystackVerifiedTransaction } from "@/lib/paystack";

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
  const end = new Date(verifiedAt);
  if (interval === "annual") end.setUTCFullYear(end.getUTCFullYear() + 1);
  else end.setUTCMonth(end.getUTCMonth() + 1);
  return { start: verifiedAt, end };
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
    return { userId: paymentAttempt.userId, plan: paymentAttempt.plan, interval: paymentAttempt.interval, amount: paymentAttempt.expectedAmount, currency: paymentAttempt.currency, alreadyVerified: true };
  }

  const transaction = await verifyPaystackTransaction(reference);
  const expectedUserId = paymentAttempt.userId;
  const transactionUserId = metadataUserId(transaction);
  const amountMatches = transaction.amount === paymentAttempt.expectedAmount;
  const currencyMatches = transaction.currency.toUpperCase() === paymentAttempt.currency;
  const referenceMatches = transaction.reference === paymentAttempt.reference;
  const userMatches = transactionUserId === expectedUserId;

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

  if (!amountMatches || !currencyMatches || !referenceMatches || !userMatches) {
    const failureCode = !amountMatches
      ? "amount_mismatch"
      : !currencyMatches
        ? "currency_mismatch"
        : !referenceMatches
          ? "reference_mismatch"
          : "metadata_user_mismatch";
    await markAttemptFailed(paymentAttempt.id, failureCode);
    throw new PaystackPaymentVerificationError("The Paystack transaction could not be verified for this payment attempt.", failureCode);
  }

  const settlement = await prisma.$transaction(async (transactionClient) => {
    const verifiedAt = new Date();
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
        currentPeriodStart: period.start,
        currentPeriodEnd: period.end,
        cancelAtPeriodEnd: false,
      },
    });

    return { userId: paymentAttempt.userId, plan: paymentAttempt.plan, interval: paymentAttempt.interval, amount: paymentAttempt.expectedAmount, currency: paymentAttempt.currency, alreadyVerified: false };
  });

  return settlement;
}
