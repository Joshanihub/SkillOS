export interface ExistingBillingState {
  plan: string;
  status: string;
  paymentProvider: string | null;
}

const BILLING_STATES_THAT_OWN_CHECKOUT = new Set(["active", "trialing", "past_due", "paused", "incomplete"]);

/** Prevent a second provider mandate while paid or unsettled billing still exists. */
export function requiresBillingReconciliationBeforeCheckout(
  subscription: ExistingBillingState | null | undefined,
): boolean {
  return Boolean(
    subscription &&
    subscription.plan !== "free" &&
    BILLING_STATES_THAT_OWN_CHECKOUT.has(subscription.status),
  );
}
