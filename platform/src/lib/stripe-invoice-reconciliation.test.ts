import assert from "node:assert/strict";
import test from "node:test";
import type Stripe from "stripe";
import {
  mapStripeInvoiceRecord,
  persistedStripeInvoiceStatus,
  preserveInvoiceStatus,
  reconcileStripeInvoiceEvent,
  resolveStripePriceConfiguration,
  resolveStripeSubscriptionPriceConfiguration,
  stripeInvoicePeriod,
  stripeInvoiceSubscriptionId,
  stripeResourceId,
  stripeSubscriptionPeriod,
  type StripePlanPriceConfiguration,
} from "./stripe-invoice-reconciliation";

const PLAN_PRICES: StripePlanPriceConfiguration[] = [
  { priceId: "price_pro_monthly", plan: "pro", interval: "monthly" },
  { priceId: "price_pro_annual", plan: "pro", interval: "annual" },
  { priceId: "price_team_monthly", plan: "team", interval: "monthly" },
  { priceId: "price_team_annual", plan: "team", interval: "annual" },
];

function stripeLine(input: {
  id?: string;
  subscriptionId?: string;
  start?: number;
  end?: number;
} = {}): Stripe.InvoiceLineItem {
  return {
    id: input.id ?? "il_1",
    period: { start: input.start ?? 1_798_761_600, end: input.end ?? 1_801_440_000 },
    parent: {
      type: "subscription_item_details",
      subscription_item_details: {
        subscription: input.subscriptionId ?? "sub_1",
        subscription_item: "si_1",
        invoice_item: null,
        proration: false,
        proration_details: null,
      },
      invoice_item_details: null,
    },
    subscription: null,
  } as unknown as Stripe.InvoiceLineItem;
}

function stripeInvoice(overrides: Partial<Stripe.Invoice> = {}): Stripe.Invoice {
  return {
    id: "in_1",
    currency: "usd",
    total: 2_900,
    subtotal: 2_500,
    total_excluding_tax: 2_500,
    total_taxes: [{ amount: 400 }],
    effective_at: null,
    created: 1_798_761_600,
    status_transitions: { finalized_at: 1_798_761_600 },
    status: "paid",
    lines: { data: [stripeLine()], has_more: false },
    parent: {
      type: "subscription_details",
      subscription_details: { subscription: "sub_1" },
      quote_details: null,
    },
    customer: "cus_1",
    ...overrides,
  } as unknown as Stripe.Invoice;
}

function stripeSubscription(overrides: Record<string, unknown> = {}): Stripe.Subscription {
  return {
    id: "sub_1",
    items: {
      data: [{
        current_period_start: 1_798_761_600,
        current_period_end: 1_801_440_000,
        price: {
          id: "price_pro_monthly",
          recurring: { interval: "month", interval_count: 1 },
        },
      }],
    },
    ...overrides,
  } as unknown as Stripe.Subscription;
}

test("Stripe expandable IDs accept string and expanded resource forms", () => {
  assert.equal(stripeResourceId("sub_1"), "sub_1");
  assert.equal(stripeResourceId({ id: "sub_2" }), "sub_2");
  assert.equal(stripeResourceId(null), null);
  assert.equal(stripeResourceId({ id: "" }), null);
});

test("subscription invoice ID comes from the parent, with line item fallback", () => {
  assert.equal(stripeInvoiceSubscriptionId(stripeInvoice()), "sub_1");
  assert.equal(stripeInvoiceSubscriptionId(stripeInvoice({
    parent: null,
    lines: { object: "list", url: "/v1/invoices/in_1/lines", data: [stripeLine({ subscriptionId: "sub_line" })], has_more: false },
  })), "sub_line");
  assert.equal(stripeInvoiceSubscriptionId(stripeInvoice({
    parent: null,
    lines: { object: "list", url: "/v1/invoices/in_1/lines", data: [], has_more: false },
  })), null);
});

test("configured price mapping is exact and rejects conflicting environment configuration", () => {
  assert.deepEqual(resolveStripePriceConfiguration("price_pro_annual", PLAN_PRICES), {
    priceId: "price_pro_annual",
    plan: "pro",
    interval: "annual",
  });
  assert.equal(resolveStripePriceConfiguration("price_unmanaged", PLAN_PRICES), null);
  assert.throws(() => resolveStripePriceConfiguration("price_pro_monthly", [
    ...PLAN_PRICES,
    { priceId: "price_pro_monthly", plan: "team", interval: "monthly" },
  ]), /conflicting SkillOS plans/);
});

test("subscription price validates the actual Stripe recurring interval", () => {
  assert.deepEqual(resolveStripeSubscriptionPriceConfiguration(stripeSubscription(), PLAN_PRICES), PLAN_PRICES[0]);
  assert.equal(resolveStripeSubscriptionPriceConfiguration(stripeSubscription({
    items: { data: [{ price: { id: "price_unknown", recurring: { interval: "month", interval_count: 1 } } }] },
  }), PLAN_PRICES), null);
  assert.throws(() => resolveStripeSubscriptionPriceConfiguration(stripeSubscription({
    items: { data: [{ price: { id: "price_pro_annual", recurring: { interval: "month", interval_count: 1 } } }] },
  }), PLAN_PRICES), /billing interval/);
  assert.throws(() => resolveStripeSubscriptionPriceConfiguration(stripeSubscription({
    items: { data: [
      { price: { id: "price_pro_monthly", recurring: { interval: "month", interval_count: 1 } } },
      { price: { id: "price_team_monthly", recurring: { interval: "month", interval_count: 1 } } },
    ] },
  }), PLAN_PRICES), /multiple configured SkillOS plan prices/);
});

test("subscription period aggregates current item periods without relying on removed subscription-level fields", () => {
  const period = stripeSubscription({
    items: {
      data: [
        { current_period_start: 1_798_761_600, current_period_end: 1_801_440_000 },
        { current_period_start: 1_798_848_000, current_period_end: 1_802_304_000 },
      ],
    },
  });
  assert.deepEqual(stripeSubscriptionPeriod(period), {
    periodStart: new Date(1_798_761_600_000),
    periodEnd: new Date(1_802_304_000_000),
  });
});

test("invoice service period uses matching subscription lines and ignores unrelated items", () => {
  const period = stripeInvoicePeriod([
    stripeLine({ id: "il_unrelated", subscriptionId: "sub_other", start: 1_798_675_200, end: 1_799_539_200 }),
    stripeLine({ id: "il_first", subscriptionId: "sub_1", start: 1_798_761_600, end: 1_801_440_000 }),
    stripeLine({ id: "il_second", subscriptionId: "sub_1", start: 1_798_848_000, end: 1_802_304_000 }),
  ], "sub_1");
  assert.deepEqual(period, {
    periodStart: new Date(1_798_761_600_000),
    periodEnd: new Date(1_802_304_000_000),
  });
  assert.equal(stripeInvoicePeriod([], "sub_1"), null);
});

test("Stripe invoice mapping stores provider totals, taxes, dates, plan, and owner", () => {
  const record = mapStripeInvoiceRecord({
    invoice: stripeInvoice(),
    lines: [stripeLine()],
    userId: "user_1",
    plan: "pro",
    interval: "monthly",
    status: "paid",
    subscriptionId: "sub_1",
  });
  assert.deepEqual(record, {
    userId: "user_1",
    reference: "stripe:in_1",
    plan: "pro",
    interval: "monthly",
    amount: 2_900,
    currency: "USD",
    periodStart: new Date(1_798_761_600_000),
    periodEnd: new Date(1_801_440_000_000),
    issuedAt: new Date(1_798_761_600_000),
    subtotal: 2_500,
    tax: 400,
    total: 2_900,
    status: "paid",
  });
});

test("Stripe invoice mapping fails closed for missing subscription period and malformed money", () => {
  const base = {
    invoice: stripeInvoice(),
    lines: [],
    userId: "user_1",
    plan: "pro" as const,
    interval: "monthly" as const,
    status: "issued" as const,
    subscriptionId: "sub_1",
  };
  assert.throws(() => mapStripeInvoiceRecord(base), /no matching subscription line period/);
  assert.throws(() => mapStripeInvoiceRecord({
    ...base,
    invoice: stripeInvoice({ currency: "US" }),
    lines: [stripeLine()],
  }), /three-letter ISO currency/);
  assert.throws(() => mapStripeInvoiceRecord({
    ...base,
    invoice: stripeInvoice({ total: Number.MAX_SAFE_INTEGER + 1 }),
    lines: [stripeLine()],
  }), /safe integer/);
});

test("provider invoice statuses map explicitly and preserve paid or refunded history", () => {
  assert.equal(persistedStripeInvoiceStatus("open"), "issued");
  assert.equal(persistedStripeInvoiceStatus("paid"), "paid");
  assert.equal(persistedStripeInvoiceStatus("void"), "cancelled");
  assert.equal(persistedStripeInvoiceStatus("uncollectible"), "uncollectible");
  assert.equal(persistedStripeInvoiceStatus("unknown_provider_state"), null);
  assert.equal(preserveInvoiceStatus("paid", "issued"), "paid");
  assert.equal(preserveInvoiceStatus("refunded", "paid"), "refunded");
  assert.equal(preserveInvoiceStatus("uncollectible", "issued"), "uncollectible");
  assert.equal(preserveInvoiceStatus("uncollectible", "paid"), "paid");
  assert.equal(preserveInvoiceStatus("issued", "paid"), "paid");
});

function reconciliationDependencies(overrides: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const persisted: unknown[] = [];
  const notifications: unknown[] = [];
  const subscription = stripeSubscription({
    customer: "cus_1",
    metadata: { skillos_user_id: "user_1" },
    status: "active",
  });
  const latestInvoice = stripeInvoice();
  const dependencies = {
    configuredPrices: PLAN_PRICES,
    provider: {
      retrieveInvoice: async (invoiceId: string) => {
        calls.push(`invoice:${invoiceId}`);
        return latestInvoice;
      },
      retrieveSubscription: async (subscriptionId: string) => {
        calls.push(`subscription:${subscriptionId}`);
        return subscription;
      },
      retrieveLines: async () => [stripeLine()],
    },
    resolveOwner: async () => ({ userId: "user_1", currentPlan: "pro", currentBillingInterval: "monthly" }),
    assertOwner: async () => { calls.push("owner-asserted"); },
    synchronizeSubscription: async () => { calls.push("subscription-synchronized"); },
    persistInvoice: async (record: unknown) => { persisted.push(record); calls.push("invoice-persisted"); },
    onPaymentFailed: (invoice: unknown, userId: unknown, plan: unknown) => {
      notifications.push({ invoice, userId, plan });
    },
    ...overrides,
  };
  return { dependencies, calls, persisted, notifications, subscription, latestInvoice };
}

test("invoice reconciliation retrieves current provider data and persists a paid invoice for its owner", async () => {
  const state = reconciliationDependencies();
  const result = await reconcileStripeInvoiceEvent(
    stripeInvoice({ id: "in_event" }),
    "invoice.paid",
    state.dependencies,
  );

  assert.equal(result, "persisted");
  assert.deepEqual(state.calls, [
    "invoice:in_event",
    "subscription:sub_1",
    "owner-asserted",
    "invoice-persisted",
    "subscription-synchronized",
  ]);
  assert.equal(state.persisted.length, 1);
  assert.equal((state.persisted[0] as { reference: string }).reference, "stripe:in_1");
  assert.deepEqual(state.notifications, []);
});

test("a late payment-failed event uses current paid state and does not send a dunning message", async () => {
  const state = reconciliationDependencies();
  state.latestInvoice.status = "paid";

  await reconcileStripeInvoiceEvent(stripeInvoice(), "invoice.payment_failed", state.dependencies);

  assert.equal((state.persisted[0] as { status: string }).status, "paid");
  assert.equal(state.notifications.length, 0);
  assert.ok(state.calls.includes("subscription-synchronized"));
});

test("an open failed invoice persists as issued and notifies only its resolved owner", async () => {
  const state = reconciliationDependencies();
  state.latestInvoice.status = "open";

  await reconcileStripeInvoiceEvent(stripeInvoice(), "invoice.payment_failed", state.dependencies);

  assert.equal((state.persisted[0] as { status: string }).status, "issued");
  assert.equal(state.notifications.length, 1);
  assert.deepEqual(state.notifications[0] && {
    userId: (state.notifications[0] as { userId: string }).userId,
    plan: (state.notifications[0] as { plan: string }).plan,
  }, { userId: "user_1", plan: "pro" });
});

test("a stale payment-failed event does not send dunning for void, uncollectible, or draft invoices", async () => {
  const cases = [
    { providerStatus: "void", persistedStatus: "cancelled" },
    { providerStatus: "uncollectible", persistedStatus: "uncollectible" },
    { providerStatus: "draft", persistedStatus: "draft" },
  ] as const;

  for (const scenario of cases) {
    const state = reconciliationDependencies();
    state.latestInvoice.status = scenario.providerStatus;

    await reconcileStripeInvoiceEvent(stripeInvoice(), "invoice.payment_failed", state.dependencies);

    assert.equal((state.persisted[0] as { status: string }).status, scenario.persistedStatus);
    assert.equal(state.notifications.length, 0, `${scenario.providerStatus} invoices must not trigger dunning`);
  }
});

test("customer or owner mismatch aborts invoice persistence", async () => {
  const wrongCustomer = reconciliationDependencies();
  wrongCustomer.subscription.customer = "cus_other";
  await assert.rejects(
    reconcileStripeInvoiceEvent(stripeInvoice(), "invoice.paid", wrongCustomer.dependencies),
    /does not match its subscription customer/,
  );
  assert.equal(wrongCustomer.persisted.length, 0);

  const wrongOwner = reconciliationDependencies({
    assertOwner: async () => { throw new Error("owner mismatch"); },
  });
  await assert.rejects(
    reconcileStripeInvoiceEvent(stripeInvoice(), "invoice.paid", wrongOwner.dependencies),
    /owner mismatch/,
  );
  assert.equal(wrongOwner.persisted.length, 0);
});

test("unmapped subscription plan and missing service period fail before persistence", async () => {
  const unmapped = reconciliationDependencies({
    provider: {
      retrieveInvoice: async () => stripeInvoice(),
      retrieveSubscription: async () => stripeSubscription({
        customer: "cus_1",
        items: { data: [{ price: { id: "price_unknown", recurring: { interval: "month", interval_count: 1 } } }] },
      }),
      retrieveLines: async () => [stripeLine()],
    },
    resolveOwner: async () => ({ userId: "user_1", currentPlan: null, currentBillingInterval: null }),
  });
  await assert.rejects(
    reconcileStripeInvoiceEvent(stripeInvoice(), "invoice.paid", unmapped.dependencies),
    /no verified SkillOS plan and interval/,
  );
  assert.equal(unmapped.persisted.length, 0);

  const missingPeriod = reconciliationDependencies({
    provider: {
      retrieveInvoice: async () => stripeInvoice(),
      retrieveSubscription: async () => stripeSubscription({ customer: "cus_1" }),
      retrieveLines: async () => [],
    },
  });
  await assert.rejects(
    reconcileStripeInvoiceEvent(stripeInvoice(), "invoice.paid", missingPeriod.dependencies),
    /no matching subscription line period/,
  );
  assert.equal(missingPeriod.persisted.length, 0);
});

test("non-subscription Stripe invoices are acknowledged without subscription or invoice writes", async () => {
  const state = reconciliationDependencies({
    provider: {
      retrieveInvoice: async () => stripeInvoice({
        parent: null,
        lines: { object: "list", url: "/v1/invoices/in_1/lines", data: [], has_more: false },
      }),
      retrieveSubscription: async () => { throw new Error("should not retrieve a subscription"); },
      retrieveLines: async () => [],
    },
  });

  assert.equal(await reconcileStripeInvoiceEvent(stripeInvoice(), "invoice.finalized", state.dependencies), "ignored_non_subscription_invoice");
  assert.equal(state.persisted.length, 0);
});
