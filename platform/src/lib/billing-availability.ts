import "server-only";

/**
 * Payment actions stay disabled until an operator explicitly enables billing
 * and all minimum Stripe configuration is present. Possessing a key alone must
 * never expose a checkout path.
 */
export function isBillingEnabled(): boolean {
  return process.env.BILLING_ENABLED === "true"
    && Boolean(process.env.STRIPE_SECRET_KEY)
    && Boolean(process.env.STRIPE_PRICE_PRO_MONTHLY)
    && Boolean(process.env.STRIPE_PRICE_TEAM_MONTHLY)
    && Boolean(process.env.STRIPE_WEBHOOK_SECRET);
}
