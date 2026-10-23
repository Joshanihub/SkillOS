/**
 * Payment actions stay disabled until an operator explicitly enables billing
 * and all minimum provider configuration is present. Possessing a key alone
 * must never expose a checkout path.
 */
import { isPaystackBillingEnabled } from "@/lib/paystack";

export type BillingProvider = "stripe" | "paystack";

export function isBillingEnabled(): boolean {
  return process.env.BILLING_ENABLED === "true"
    && Boolean(process.env.STRIPE_SECRET_KEY)
    && Boolean(process.env.STRIPE_PRICE_PRO_MONTHLY)
    && Boolean(process.env.STRIPE_PRICE_TEAM_MONTHLY)
    && Boolean(process.env.STRIPE_WEBHOOK_SECRET);
}

/** Existing Stripe customers can manage billing without configured checkout prices. */
export function isStripePortalEnabled(): boolean {
  return process.env.BILLING_ENABLED === "true"
    && Boolean(process.env.STRIPE_SECRET_KEY)
    && Boolean(process.env.STRIPE_WEBHOOK_SECRET);
}

/**
 * Selects the explicitly enabled rail. Paystack takes precedence only when its
 * dedicated flag is on, allowing an operator to keep a ready Stripe fallback.
 */
export function getBillingProvider(): BillingProvider | null {
  if (isPaystackBillingEnabled()) return "paystack";
  return isBillingEnabled() ? "stripe" : null;
}
