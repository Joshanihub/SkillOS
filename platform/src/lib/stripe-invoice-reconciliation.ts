import { Prisma } from "@prisma/client";
import type Stripe from "stripe";
import { prisma } from "@/lib/prisma";

export type SkillOSPaidPlan = "pro" | "team";
export type SkillOSBillingInterval = "monthly" | "annual";
export type PersistedStripeInvoiceStatus = "draft" | "issued" | "paid" | "uncollectible" | "cancelled";

export interface StripePlanPriceConfiguration {
  priceId: string | undefined;
  plan: SkillOSPaidPlan;
  interval: SkillOSBillingInterval;
}

export interface StripeInvoiceRecord {
  userId: string;
  reference: string;
  plan: SkillOSPaidPlan;
  interval: SkillOSBillingInterval;
  amount: number;
  currency: string;
  periodStart: Date;
  periodEnd: Date;
  issuedAt: Date;
  subtotal: number;
  tax: number | null;
  total: number;
  status: PersistedStripeInvoiceStatus;
}

export type StripeInvoiceEventType =
  | "invoice.finalized"
  | "invoice.payment_failed"
  | "invoice.paid"
  | "invoice.voided"
  | "invoice.marked_uncollectible";

export interface StripeInvoiceOwnerSnapshot {
  userId: string | null;
  currentPlan: string | null;
  currentBillingInterval: string | null;
}

export interface StripeInvoiceReconciliationDependencies {
  configuredPrices: StripePlanPriceConfiguration[];
  provider: {
    retrieveInvoice(invoiceId: string): Promise<Stripe.Invoice>;
    retrieveSubscription(subscriptionId: string): Promise<Stripe.Subscription>;
    retrieveLines(invoice: Stripe.Invoice, subscriptionId: string): Promise<Stripe.InvoiceLineItem[]>;
  };
  resolveOwner(subscription: Stripe.Subscription): Promise<StripeInvoiceOwnerSnapshot>;
  assertOwner(userId: string, subscriptionId: string): Promise<void>;
  synchronizeSubscription(subscription: Stripe.Subscription): Promise<void>;
  persistInvoice(record: StripeInvoiceRecord): Promise<void>;
  onPaymentFailed(invoice: Stripe.Invoice, userId: string, plan: SkillOSPaidPlan): void;
}

export type StripeInvoiceReconciliationResult = "ignored_non_subscription_invoice" | "persisted";

export const STRIPE_INVOICE_REFERENCE_PREFIX = "stripe:";
const STRIPE_INVOICE_TRANSACTION_MAX_WAIT_MS = 10_000;
const STRIPE_INVOICE_TRANSACTION_TIMEOUT_MS = 15_000;

export function stripeResourceId(value: string | { id: string } | null | undefined): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  if (value && typeof value === "object" && typeof value.id === "string" && value.id.length > 0) return value.id;
  return null;
}

export function resolveStripePriceConfiguration(
  priceId: string | null | undefined,
  configurations: StripePlanPriceConfiguration[],
): StripePlanPriceConfiguration | null {
  if (!priceId) return null;
  const matches = configurations.filter((configuration) => configuration.priceId === priceId);
  if (matches.length === 0) return null;

  const distinctMappings = new Set(matches.map(({ plan, interval }) => `${plan}:${interval}`));
  if (distinctMappings.size !== 1) {
    throw new Error("A Stripe price ID is configured for conflicting SkillOS plans.");
  }
  return matches[0] ?? null;
}

export function resolveStripeSubscriptionPriceConfiguration(
  subscription: Stripe.Subscription,
  configurations: StripePlanPriceConfiguration[],
): StripePlanPriceConfiguration | null {
  const matchedItems = subscription.items.data.flatMap((item) => {
    const configuration = resolveStripePriceConfiguration(item.price.id, configurations);
    if (!configuration) return [];

    const recurring = item.price.recurring;
    const recurringIntervalMatches = configuration.interval === "monthly"
      ? recurring?.interval === "month" && recurring.interval_count === 1
      : recurring?.interval === "year" && recurring.interval_count === 1;
    if (!recurringIntervalMatches) {
      throw new Error("The configured Stripe plan price has a billing interval that does not match its price ID.");
    }
    return [configuration];
  });

  const distinctMappings = new Map(matchedItems.map((configuration) => [
    `${configuration.plan}:${configuration.interval}`,
    configuration,
  ]));
  if (distinctMappings.size > 1) {
    throw new Error("The Stripe subscription contains multiple configured SkillOS plan prices.");
  }
  return distinctMappings.values().next().value ?? null;
}

export function stripeSubscriptionPeriod(subscription: Stripe.Subscription): {
  periodStart: Date | undefined;
  periodEnd: Date | undefined;
} {
  const periodStarts = subscription.items.data
    .map((item) => unixSecondsToDate(item.current_period_start))
    .filter((date): date is Date => date !== undefined);
  const periodEnds = subscription.items.data
    .map((item) => unixSecondsToDate(item.current_period_end))
    .filter((date): date is Date => date !== undefined);

  return {
    periodStart: periodStarts.length > 0
      ? new Date(Math.min(...periodStarts.map((date) => date.getTime())))
      : undefined,
    periodEnd: periodEnds.length > 0
      ? new Date(Math.max(...periodEnds.map((date) => date.getTime())))
      : undefined,
  };
}

export function stripeInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const parentSubscription = invoice.parent?.subscription_details?.subscription;
  if (parentSubscription) return stripeResourceId(parentSubscription);

  for (const line of invoice.lines.data) {
    const lineSubscription = line.parent?.subscription_item_details?.subscription ??
      line.parent?.invoice_item_details?.subscription ??
      line.subscription;
    const subscriptionId = stripeResourceId(lineSubscription);
    if (subscriptionId) return subscriptionId;
  }
  return null;
}

export function stripeInvoicePeriod(
  lines: Stripe.InvoiceLineItem[],
  subscriptionId: string,
): { periodStart: Date; periodEnd: Date } | null {
  const matchingPeriods = lines.flatMap((line) => {
    const lineSubscription = line.parent?.subscription_item_details?.subscription ??
      line.parent?.invoice_item_details?.subscription ??
      line.subscription;
    if (stripeResourceId(lineSubscription) !== subscriptionId) return [];

    const periodStart = unixSecondsToDate(line.period.start);
    const periodEnd = unixSecondsToDate(line.period.end);
    if (!periodStart || !periodEnd || periodEnd.getTime() < periodStart.getTime()) return [];
    return [{ periodStart, periodEnd }];
  });

  if (matchingPeriods.length === 0) return null;
  return {
    periodStart: new Date(Math.min(...matchingPeriods.map(({ periodStart }) => periodStart.getTime()))),
    periodEnd: new Date(Math.max(...matchingPeriods.map(({ periodEnd }) => periodEnd.getTime()))),
  };
}

export function persistedStripeInvoiceStatus(
  providerStatus: Stripe.Invoice.Status | null,
): PersistedStripeInvoiceStatus | null {
  switch (providerStatus) {
    case "draft": return "draft";
    case "open": return "issued";
    case "paid": return "paid";
    case "uncollectible": return "uncollectible";
    case "void": return "cancelled";
    default: return null;
  }
}

export function preserveInvoiceStatus(existingStatus: string, incomingStatus: PersistedStripeInvoiceStatus): string {
  if (["paid", "partially_refunded", "refunded", "cancelled"].includes(existingStatus)) return existingStatus;
  if (existingStatus === "uncollectible" && incomingStatus !== "paid") return existingStatus;
  return incomingStatus;
}

export function mapStripeInvoiceRecord(input: {
  invoice: Stripe.Invoice;
  lines: Stripe.InvoiceLineItem[];
  userId: string;
  plan: SkillOSPaidPlan;
  interval: SkillOSBillingInterval;
  status: PersistedStripeInvoiceStatus;
  subscriptionId: string;
}): StripeInvoiceRecord {
  const { invoice, lines, userId, plan, interval, status, subscriptionId } = input;
  if (!invoice.id || !userId || !subscriptionId) {
    throw new TypeError("Stripe invoice ID, subscription owner, and subscription ID are required.");
  }
  if (!/^[a-z]{3}$/i.test(invoice.currency)) {
    throw new TypeError("Stripe invoice currency must be a three-letter ISO currency code.");
  }
  if (![invoice.total, invoice.subtotal].every(Number.isSafeInteger)) {
    throw new TypeError("Stripe invoice totals must be safe integer minor-unit amounts.");
  }

  const servicePeriod = stripeInvoicePeriod(lines, subscriptionId);
  if (!servicePeriod) {
    throw new Error("Stripe subscription invoice has no matching subscription line period.");
  }

  const issuedAt = unixSecondsToDate(
    invoice.effective_at ?? invoice.status_transitions.finalized_at ?? invoice.created,
  );
  if (!issuedAt) throw new TypeError("Stripe invoice has no valid issue timestamp.");

  const taxAmounts = invoice.total_taxes?.map((tax) => tax.amount) ?? [];
  if (!taxAmounts.every(Number.isSafeInteger)) {
    throw new TypeError("Stripe invoice tax amounts must be safe integer minor-unit amounts.");
  }
  const tax = taxAmounts.length > 0 ? taxAmounts.reduce((total, amount) => total + amount, 0) : null;
  if (tax !== null && !Number.isSafeInteger(tax)) {
    throw new TypeError("Stripe invoice tax total exceeds the safe integer range.");
  }

  const subtotal = invoice.total_excluding_tax ?? invoice.subtotal;
  if (!Number.isSafeInteger(subtotal)) {
    throw new TypeError("Stripe invoice subtotal must be a safe integer minor-unit amount.");
  }

  return {
    userId,
    reference: `${STRIPE_INVOICE_REFERENCE_PREFIX}${invoice.id}`,
    plan,
    interval,
    amount: invoice.total,
    currency: invoice.currency.toUpperCase(),
    periodStart: servicePeriod.periodStart,
    periodEnd: servicePeriod.periodEnd,
    issuedAt,
    subtotal,
    tax,
    total: invoice.total,
    status,
  };
}

export async function reconcileStripeInvoiceEvent(
  eventInvoice: Stripe.Invoice,
  eventType: StripeInvoiceEventType,
  dependencies: StripeInvoiceReconciliationDependencies,
): Promise<StripeInvoiceReconciliationResult> {
  const invoice = await dependencies.provider.retrieveInvoice(eventInvoice.id);
  const subscriptionId = stripeInvoiceSubscriptionId(invoice);
  if (!subscriptionId) return "ignored_non_subscription_invoice";

  const invoiceCustomerId = stripeResourceId(invoice.customer);
  if (!invoiceCustomerId) throw new Error("Stripe subscription invoice does not identify its customer.");

  const subscription = await dependencies.provider.retrieveSubscription(subscriptionId);
  const subscriptionCustomerId = stripeResourceId(subscription.customer);
  if (!subscriptionCustomerId || subscriptionCustomerId !== invoiceCustomerId) {
    throw new Error("Stripe invoice customer does not match its subscription customer.");
  }

  const owner = await dependencies.resolveOwner(subscription);
  if (!owner.userId) throw new Error("No persisted or metadata account owner matches this Stripe subscription.");
  await dependencies.assertOwner(owner.userId, subscriptionId);

  const configuredPrice = resolveStripeSubscriptionPriceConfiguration(subscription, dependencies.configuredPrices);
  const plan = configuredPrice?.plan ?? paidPlanOrNull(owner.currentPlan);
  const interval = configuredPrice?.interval ?? billingIntervalOrNull(owner.currentBillingInterval);
  if (!plan || !interval) {
    throw new Error("Stripe invoice subscription has no verified SkillOS plan and interval.");
  }

  const status = persistedStripeInvoiceStatus(invoice.status);
  if (!status) throw new Error("Stripe invoice has an unsupported current provider status.");
  const lines = await dependencies.provider.retrieveLines(invoice, subscriptionId);
  const record = mapStripeInvoiceRecord({
    invoice,
    lines,
    userId: owner.userId,
    plan,
    interval,
    status,
    subscriptionId,
  });

  await dependencies.persistInvoice(record);
  // Stripe events can arrive out of order. Synchronize from the current
  // provider subscription rather than treating an old invoice event as truth.
  await dependencies.synchronizeSubscription(subscription);
  if (eventType === "invoice.payment_failed" && status === "issued") {
    dependencies.onPaymentFailed(invoice, owner.userId, plan);
  }
  return "persisted";
}

export async function persistStripeInvoiceRecord(record: StripeInvoiceRecord): Promise<void> {
  await prisma.$transaction(async (transaction) => {
    const existing = await transaction.invoice.findUnique({
      where: { reference: record.reference },
      select: { id: true, userId: true, status: true },
    });

    if (existing && existing.userId !== record.userId) {
      throw new Error("Stripe invoice reference is already associated with a different account.");
    }

    if (!existing) {
      await transaction.invoice.create({ data: record });
      return;
    }

    await transaction.invoice.update({
      where: { id: existing.id },
      data: {
        ...record,
        status: preserveInvoiceStatus(existing.status, record.status),
      },
    });
  }, {
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    maxWait: STRIPE_INVOICE_TRANSACTION_MAX_WAIT_MS,
    timeout: STRIPE_INVOICE_TRANSACTION_TIMEOUT_MS,
  });
}

function unixSecondsToDate(value: unknown): Date | undefined {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) return undefined;
  const date = new Date(value * 1_000);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

function paidPlanOrNull(value: string | null): SkillOSPaidPlan | null {
  return value === "pro" || value === "team" ? value : null;
}

function billingIntervalOrNull(value: string | null): SkillOSBillingInterval | null {
  return value === "monthly" || value === "annual" ? value : null;
}
