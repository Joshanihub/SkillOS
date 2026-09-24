import { prisma } from "@/lib/prisma";

type SubscriptionSnapshot = {
  id: string;
  plan: string;
  status: string;
  paymentProvider: string | null;
  paymentSubscriptionId: string | null;
  currentPeriodEnd: Date | null;
};

/**
 * Downgrades an expired, one-off Paystack period to Free exactly once.
 *
 * Failure mode: database failures are deliberately propagated so callers do
 * not make an access-control decision using a stale paid plan. Recurring
 * Paystack subscriptions (SUB_ codes) are excluded because their lifecycle is
 * controlled by Paystack webhook events.
 */
export async function expireOneOffPaystackPeriodIfNeeded(
  subscription: SubscriptionSnapshot | null,
  now: Date = new Date(),
): Promise<boolean> {
  if (
    !subscription ||
    subscription.paymentProvider !== "paystack" ||
    subscription.status !== "active" ||
    subscription.plan === "free" ||
    !subscription.currentPeriodEnd ||
    subscription.currentPeriodEnd > now ||
    subscription.paymentSubscriptionId?.startsWith("SUB_")
  ) {
    return false;
  }

  const expiration = await prisma.subscription.updateMany({
    where: {
      id: subscription.id,
      paymentProvider: "paystack",
      status: "active",
      plan: { not: "free" },
      currentPeriodEnd: { lte: now },
    },
    data: {
      plan: "free",
      verticalAddons: "",
      paymentProvider: null,
      paymentCustomerId: null,
      paymentSubscriptionId: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    },
  });
  return expiration.count === 1;
}

/** Returns the plan that may be used for this request after expiry handling. */
export function effectivePlanAfterOneOffPaystackExpiry(
  subscription: Pick<SubscriptionSnapshot, "plan" | "paymentProvider" | "paymentSubscriptionId" | "currentPeriodEnd"> | null,
  now: Date = new Date(),
): string {
  if (
    subscription?.paymentProvider === "paystack" &&
    subscription.plan !== "free" &&
    subscription.currentPeriodEnd &&
    subscription.currentPeriodEnd <= now &&
    !subscription.paymentSubscriptionId?.startsWith("SUB_")
  ) {
    return "free";
  }
  return subscription?.plan ?? "free";
}
