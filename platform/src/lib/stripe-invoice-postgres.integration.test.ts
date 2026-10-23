import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { prisma } from "@/lib/prisma";
import { persistStripeInvoiceRecord, type StripeInvoiceRecord } from "@/lib/stripe-invoice-reconciliation";

const RUN_POSTGRES_INTEGRATION = process.env.SKILLOS_RUN_STRIPE_INVOICE_POSTGRES_INTEGRATION === "1";

function assertDedicatedLoopbackDatabase(): void {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required for the Stripe invoice PostgreSQL integration test.");

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL is invalid for the Stripe invoice PostgreSQL integration test.");
  }

  if (!(parsedUrl.hostname === "127.0.0.1" || parsedUrl.hostname === "localhost") ||
      decodeURIComponent(parsedUrl.pathname) !== "/skillos_billing_test") {
    throw new Error("Stripe invoice integration writes require the dedicated skillos_billing_test database on loopback.");
  }
}

function invoiceRecord(userId: string, reference: string, status: StripeInvoiceRecord["status"]): StripeInvoiceRecord {
  const periodStart = new Date("2026-10-01T00:00:00.000Z");
  const periodEnd = new Date("2026-11-01T00:00:00.000Z");
  return {
    userId,
    reference,
    plan: "pro",
    interval: "annual",
    amount: 29_000,
    currency: "USD",
    periodStart,
    periodEnd,
    issuedAt: periodStart,
    subtotal: 25_000,
    tax: 4_000,
    total: 29_000,
    status,
  };
}

test("Stripe invoice persistence is owner-scoped, idempotent, and does not regress settled status", {
  skip: !RUN_POSTGRES_INTEGRATION,
}, async (context) => {
  assertDedicatedLoopbackDatabase();

  const testRunId = randomUUID();
  const references = [`stripe:in_${testRunId}`];
  const createdUsers = await prisma.user.createMany({
    data: [
      { email: `stripe-invoice-owner-${testRunId}@example.invalid` },
      { email: `stripe-invoice-other-${testRunId}@example.invalid` },
    ],
  });
  assert.equal(createdUsers.count, 2);
  const owner = await prisma.user.findUniqueOrThrow({
    where: { email: `stripe-invoice-owner-${testRunId}@example.invalid` },
    select: { id: true },
  });
  const otherOwner = await prisma.user.findUniqueOrThrow({
    where: { email: `stripe-invoice-other-${testRunId}@example.invalid` },
    select: { id: true },
  });

  context.after(async () => {
    await prisma.invoice.deleteMany({ where: { reference: { in: references } } });
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, otherOwner.id] } } });
    await prisma.$disconnect();
  });

  await persistStripeInvoiceRecord(invoiceRecord(owner.id, references[0]!, "issued"));
  await persistStripeInvoiceRecord(invoiceRecord(owner.id, references[0]!, "paid"));
  await persistStripeInvoiceRecord(invoiceRecord(owner.id, references[0]!, "issued"));

  const persistedInvoice = await prisma.invoice.findUniqueOrThrow({
    where: { reference: references[0] },
    select: { userId: true, status: true, plan: true, interval: true, amount: true, subtotal: true, tax: true, total: true },
  });
  assert.deepEqual(persistedInvoice, {
    userId: owner.id,
    status: "paid",
    plan: "pro",
    interval: "annual",
    amount: 29_000,
    subtotal: 25_000,
    tax: 4_000,
    total: 29_000,
  });

  await assert.rejects(
    persistStripeInvoiceRecord(invoiceRecord(otherOwner.id, references[0]!, "paid")),
    /different account/,
  );
  assert.equal(await prisma.invoice.count({ where: { reference: references[0] } }), 1);
});
