export interface PaystackAccessSubscription {
  plan: string;
  status?: string;
  paymentProvider: string | null;
  paymentSubscriptionId: string | null;
  currentPeriodEnd: Date | null;
}

/**
 * A recurring Paystack payment failure preserves access only through the
 * already-paid period. Keep the provider subscription identity and plan in the
 * billing ledger so a later verified renewal can restore access.
 */
export function effectivePaystackAccessPlan(
  subscription: PaystackAccessSubscription | null | undefined,
  now = new Date(),
): string {
  if (!subscription) return "free";
  if (subscription.paymentProvider !== "paystack" || subscription.plan === "free") return subscription.plan;

  const periodExpired = subscription.currentPeriodEnd === null || subscription.currentPeriodEnd <= now;
  const recurring = subscription.paymentSubscriptionId?.startsWith("SUB_") === true;
  const expiredOneOff = !recurring && periodExpired;
  const failedRecurringPeriodExpired = recurring && subscription.status === "past_due" && periodExpired;

  return expiredOneOff || failedRecurringPeriodExpired ? "free" : subscription.plan;
}
