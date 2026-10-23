import assert from "node:assert/strict";
import test from "node:test";
import { isStripePortalEnabled } from "./billing-availability";

const originalEnvironment = { ...process.env };

test.afterEach(() => {
  process.env = { ...originalEnvironment };
});

test("Stripe portal availability requires the explicit billing flag, key, and webhook", () => {
  process.env.BILLING_ENABLED = "true";
  process.env.STRIPE_SECRET_KEY = "sk_test_placeholder";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_placeholder";
  delete process.env.STRIPE_PRICE_PRO_MONTHLY;
  delete process.env.STRIPE_PRICE_TEAM_MONTHLY;

  assert.equal(isStripePortalEnabled(), true);
});

test("Stripe portal availability remains off when the provider or webhook is not ready", () => {
  process.env.BILLING_ENABLED = "false";
  process.env.STRIPE_SECRET_KEY = "sk_test_placeholder";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_placeholder";
  assert.equal(isStripePortalEnabled(), false);

  process.env.BILLING_ENABLED = "true";
  delete process.env.STRIPE_WEBHOOK_SECRET;
  assert.equal(isStripePortalEnabled(), false);
});
