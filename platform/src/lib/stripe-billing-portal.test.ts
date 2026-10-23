import assert from "node:assert/strict";
import test from "node:test";
import type Stripe from "stripe";
import {
  createStripeBillingPortalUrl,
  getStripePortalReturnUrl,
  isStripeBillingPortalUrl,
} from "./stripe-billing-portal";

test("Stripe portal return URL uses the configured site origin", () => {
  assert.equal(
    getStripePortalReturnUrl({ publicUrl: "https://skillos.example", environment: "production" }),
    "https://skillos.example/dashboard/subscription",
  );
});

test("Stripe portal return URL accepts Vercel's host when the public URL is absent", () => {
  assert.equal(
    getStripePortalReturnUrl({ vercelUrl: "skillos-preview.vercel.app", environment: "production" }),
    "https://skillos-preview.vercel.app/dashboard/subscription",
  );
});

test("Stripe portal return URL only accepts loopback HTTP origins in development", () => {
  assert.equal(
    getStripePortalReturnUrl({ requestOrigin: "http://localhost:3001", environment: "development" }),
    "http://localhost:3001/dashboard/subscription",
  );
  assert.equal(
    getStripePortalReturnUrl({ requestOrigin: "http://attacker.example", environment: "development" }),
    null,
  );
  assert.equal(
    getStripePortalReturnUrl({ requestOrigin: "http://localhost:3000", environment: "production" }),
    null,
  );
});

test("Stripe portal return URL rejects malformed or path-bearing configured origins", () => {
  assert.equal(
    getStripePortalReturnUrl({ publicUrl: "https://skillos.example/attacker?next=https://evil.example", environment: "production" }),
    null,
  );
  assert.equal(
    getStripePortalReturnUrl({ publicUrl: "https://user:secret@skillos.example", environment: "production" }),
    null,
  );
  assert.equal(
    getStripePortalReturnUrl({ environment: "production" }),
    null,
  );
});

test("Stripe portal session forwards the owner customer and trusted return URL", async () => {
  let received: { customer: string; return_url: string } | null = null;
  const fakeStripe = {
    billingPortal: {
      sessions: {
        create: async (input: { customer: string; return_url: string }) => {
          received = input;
          return { url: "https://billing.stripe.com/p/session/test" };
        },
      },
    },
  } as unknown as Stripe;

  const url = await createStripeBillingPortalUrl(
    fakeStripe,
    "cus_owner_123",
    "https://skillos.example/dashboard/subscription",
  );

  assert.equal(url, "https://billing.stripe.com/p/session/test");
  assert.deepEqual(received, {
    customer: "cus_owner_123",
    return_url: "https://skillos.example/dashboard/subscription",
  });
});

test("Stripe portal session rejects URLs outside Stripe's hosted billing portal", async () => {
  assert.equal(isStripeBillingPortalUrl("https://billing.stripe.com/p/session/test"), true);
  assert.equal(isStripeBillingPortalUrl("https://billing.stripe.com.evil.example/session"), false);
  assert.equal(isStripeBillingPortalUrl("http://billing.stripe.com/session"), false);

  const fakeStripe = {
    billingPortal: {
      sessions: {
        create: async () => ({ url: "https://evil.example/collect" }),
      },
    },
  } as unknown as Stripe;

  await assert.rejects(
    createStripeBillingPortalUrl(fakeStripe, "cus_owner_123", "https://skillos.example/dashboard/subscription"),
    /invalid billing portal URL/i,
  );
});

test("Stripe portal session preserves provider errors for the route to classify", async () => {
  const fakeStripe = {
    billingPortal: {
      sessions: {
        create: async () => {
          throw new Error("provider unavailable");
        },
      },
    },
  } as unknown as Stripe;

  await assert.rejects(
    createStripeBillingPortalUrl(fakeStripe, "cus_owner_123", "https://skillos.example/dashboard/subscription"),
    /provider unavailable/,
  );
});
