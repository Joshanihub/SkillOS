import Stripe from "stripe";

/** Create a Stripe client from server-only configuration. Never log the key. */
export function getStripeClient(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) throw new Error("STRIPE_SECRET_KEY is not configured.");
  return new Stripe(secretKey, { apiVersion: "2026-08-26.dahlia" });
}
