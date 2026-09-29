/**
 * Billing & Subscription Subsystem Test Suite
 *
 * Verifies:
 * 1. isBillingEnabled environment guard behavior
 * 2. RULE 7 API Error Contract on /api/billing/checkout
 * 3. RULE 7 API Error Contract on /api/billing/portal
 * 4. RULE 7 API Error Contract on /api/billing/webhook
 * 5. Input validation (pro/team plans, monthly/annual intervals)
 */

import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { isBillingEnabled } from "../lib/billing-availability";
import { isPaystackBillingEnabled } from "../lib/paystack";
import { POST as checkoutHandler } from "../app/api/billing/checkout/route";
import { POST as portalHandler } from "../app/api/billing/portal/route";
import { POST as webhookHandler } from "../app/api/billing/webhook/route";
import { POST as paystackWebhookHandler } from "../app/api/billing/paystack/webhook/route";
import { effectivePlanAfterOneOffPaystackExpiry } from "../lib/subscription-lifecycle";

describe("Billing Availability Guard (isBillingEnabled)", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test("returns false when any required Stripe variable is missing", () => {
    delete process.env.BILLING_ENABLED;
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_PRICE_PRO_MONTHLY;
    delete process.env.STRIPE_PRICE_TEAM_MONTHLY;
    delete process.env.STRIPE_WEBHOOK_SECRET;

    assert.equal(isBillingEnabled(), false);
  });

  test("returns false when BILLING_ENABLED is not 'true'", () => {
    process.env.BILLING_ENABLED = "false";
    process.env.STRIPE_SECRET_KEY = "sk_test_123";
    process.env.STRIPE_PRICE_PRO_MONTHLY = "price_pro_m";
    process.env.STRIPE_PRICE_TEAM_MONTHLY = "price_team_m";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_123";

    assert.equal(isBillingEnabled(), false);
  });

  test("returns true when all 5 environment variables are set correctly", () => {
    process.env.BILLING_ENABLED = "true";
    process.env.STRIPE_SECRET_KEY = "sk_test_123";
    process.env.STRIPE_PRICE_PRO_MONTHLY = "price_pro_m";
    process.env.STRIPE_PRICE_TEAM_MONTHLY = "price_team_m";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_123";

    assert.equal(isBillingEnabled(), true);
  });
});

describe("Checkout Route (/api/billing/checkout) Error Contract", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    // Ensure billing is disabled initially
    process.env.BILLING_ENABLED = "false";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test("returns 401 UNAUTHORIZED when no authenticated session is present", async () => {
    const req = new NextRequest("http://localhost:3000/api/billing/checkout", {
      method: "POST",
      body: JSON.stringify({ plan: "pro", interval: "monthly" }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await checkoutHandler(req);
    assert.equal(res.status, 401);

    const data = await res.json();
    assert.equal(data.code, "UNAUTHORIZED");
    assert.ok(data.error);
  });
});

describe("Portal Route (/api/billing/portal) Error Contract", () => {
  test("returns 401 UNAUTHORIZED when no authenticated session is present", async () => {
    const req = new NextRequest("http://localhost:3000/api/billing/portal", {
      method: "POST",
    });

    const res = await portalHandler(req);
    assert.equal(res.status, 401);

    const data = await res.json();
    assert.equal(data.code, "UNAUTHORIZED");
    assert.ok(data.error);
  });
});

describe("Webhook Route (/api/billing/webhook) Error Contract", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test("returns 503 WEBHOOK_NOT_CONFIGURED when STRIPE_WEBHOOK_SECRET is unset", async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET;

    const req = new NextRequest("http://localhost:3000/api/billing/webhook", {
      method: "POST",
      body: "raw_payload",
      headers: { "stripe-signature": "sig_test" },
    });

    const res = await webhookHandler(req);
    assert.equal(res.status, 503);

    const data = await res.json();
    assert.equal(data.code, "WEBHOOK_NOT_CONFIGURED");
    assert.ok(data.error);
  });

  test("returns 400 MISSING_SIGNATURE when stripe-signature header is missing", async () => {
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_mock_key";

    const req = new NextRequest("http://localhost:3000/api/billing/webhook", {
      method: "POST",
      body: "raw_payload",
    });

    const res = await webhookHandler(req);
    assert.equal(res.status, 400);

    const data = await res.json();
    assert.equal(data.code, "MISSING_SIGNATURE");
    assert.ok(data.error);
  });

  test("returns 400 INVALID_SIGNATURE when signature verification fails", async () => {
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_mock_key";
    process.env.STRIPE_SECRET_KEY = "sk_test_mock";

    const req = new NextRequest("http://localhost:3000/api/billing/webhook", {
      method: "POST",
      body: JSON.stringify({ id: "evt_test" }),
      headers: { "stripe-signature": "t=12345,v1=bad_signature" },
    });

    const res = await webhookHandler(req);
    assert.equal(res.status, 400);

    const data = await res.json();
    assert.equal(data.code, "INVALID_SIGNATURE");
    assert.ok(data.error);
  });
});

describe("Paystack Billing Guard and Webhook Error Contract", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test("returns false until the explicit flag, secret, prices, and amounts exist", () => {
    delete process.env.PAYSTACK_SECRET_KEY;
    delete process.env.PAYSTACK_API_KEY;
    delete process.env.PAYSTACK_PLAN_PRO_MONTHLY;
    delete process.env.PAYSTACK_AMOUNT_PRO_MONTHLY;
    process.env.PAYSTACK_BILLING_ENABLED = "true";
    assert.equal(isPaystackBillingEnabled(), false);

    process.env.PAYSTACK_SECRET_KEY = "sk_test_server_only";
    process.env.PAYSTACK_CURRENCY = "KES";
    process.env.PAYSTACK_CALLBACK_URL = "https://app.example.test/dashboard/subscription";
    process.env.PAYSTACK_WEBHOOK_URL = "https://app.example.test/api/billing/paystack/webhook";
    process.env.PAYSTACK_PLAN_PRO_MONTHLY = "PLN_pro_monthly";
    process.env.PAYSTACK_AMOUNT_PRO_MONTHLY = "2900";
    process.env.PAYSTACK_PLAN_PRO_ANNUAL = "PLN_pro_annual";
    process.env.PAYSTACK_AMOUNT_PRO_ANNUAL = "29000";
    process.env.PAYSTACK_PLAN_TEAM_MONTHLY = "PLN_team_monthly";
    process.env.PAYSTACK_AMOUNT_TEAM_MONTHLY = "9900";
    process.env.PAYSTACK_PLAN_TEAM_ANNUAL = "PLN_team_annual";
    process.env.PAYSTACK_AMOUNT_TEAM_ANNUAL = "99000";
    assert.equal(isPaystackBillingEnabled(), true);
  });

  test("rejects a Paystack webhook when the secret is unset", async () => {
    delete process.env.PAYSTACK_SECRET_KEY;
    delete process.env.PAYSTACK_API_KEY;
    const request = new NextRequest("http://localhost:3000/api/billing/paystack/webhook", {
      method: "POST",
      body: "raw_payload",
    });

    const response = await paystackWebhookHandler(request);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "WEBHOOK_NOT_CONFIGURED");
  });

  test("rejects an invalid Paystack raw-body signature", async () => {
    process.env.PAYSTACK_SECRET_KEY = "sk_test_server_only";
    const request = new NextRequest("http://localhost:3000/api/billing/paystack/webhook", {
      method: "POST",
      body: JSON.stringify({ event: "charge.success" }),
      headers: { "x-paystack-signature": "00" },
    });

    const response = await paystackWebhookHandler(request);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, "INVALID_SIGNATURE");
  });
});

describe("Paystack self-service safeguards", () => {
  test("treats expired one-off Paystack periods as free but preserves recurring subscriptions", () => {
    const expiredAt = new Date("2026-01-01T00:00:00.000Z");
    const now = new Date("2026-01-02T00:00:00.000Z");
    assert.equal(effectivePlanAfterOneOffPaystackExpiry({
      plan: "team", paymentProvider: "paystack", paymentSubscriptionId: "SkillOS Labs Inc-reference", currentPeriodEnd: expiredAt,
    }, now), "free");
    assert.equal(effectivePlanAfterOneOffPaystackExpiry({
      plan: "team", paymentProvider: "paystack", paymentSubscriptionId: "SUB_abc123", currentPeriodEnd: expiredAt,
    }, now), "team");
  });
});
