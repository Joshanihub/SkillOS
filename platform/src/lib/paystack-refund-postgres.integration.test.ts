import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { prisma } from "@/lib/prisma";
import { handleRefundProcessed } from "@/lib/paystack-webhook-handlers";

const RUN_POSTGRES_INTEGRATION = process.env.SKILLOS_RUN_REFUND_POSTGRES_INTEGRATION === "1";

function assertDedicatedLoopbackDatabase(): void {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required for the refund PostgreSQL integration test.");

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL is invalid for the refund PostgreSQL integration test.");
  }

  if (!(["127.0.0.1", "localhost"].includes(parsedUrl.hostname)) ||
      decodeURIComponent(parsedUrl.pathname) !== "/skillos_billing_test") {
    throw new Error("Refund integration writes require the dedicated skillos_billing_test database on loopback.");
  }
}

function processedRefund(refundReference: string, transactionReference: string, amount: number, currency = "USD") {
  return {
    event: "refund.processed",
    data: {
      status: "processed",
      refund_reference: refundReference,
      transaction_reference: transactionReference,
      amount,
      currency,
    },
  };
}

async function createPaidInvoice(userId: string, reference: string, total: number, status = "paid") {
  const periodStart = new Date("2026-10-01T00:00:00.000Z");
  const periodEnd = new Date("2026-11-01T00:00:00.000Z");
  return prisma.invoice.create({
    data: {
      userId,
      reference,
      amount: total,
      currency: "USD",
      plan: "pro",
      interval: "monthly",
      subtotal: total,
      total,
      periodStart,
      periodEnd,
      status,
    },
    select: { id: true, reference: true },
  });
}

test("processed Paystack refunds persist idempotently and serialize concurrent accounting", {
  skip: !RUN_POSTGRES_INTEGRATION,
}, async (context) => {
  assertDedicatedLoopbackDatabase();

  const testRunId = randomUUID();
  const createdInvoiceIds: string[] = [];
  const createdUser = await prisma.user.create({
    data: { email: `refund-integration-${testRunId}@example.invalid` },
    select: { id: true },
  });

  context.after(async () => {
    await prisma.paystackRefund.deleteMany({ where: { invoiceId: { in: createdInvoiceIds } } });
    await prisma.invoice.deleteMany({ where: { id: { in: createdInvoiceIds } } });
    await prisma.user.delete({ where: { id: createdUser.id } });
    await prisma.$disconnect();
  });

  const idempotentInvoice = await createPaidInvoice(createdUser.id, `refund-idempotent-${testRunId}`, 10_000);
  createdInvoiceIds.push(idempotentInvoice.id);
  const firstRefund = processedRefund(`refund-first-${testRunId}`, idempotentInvoice.reference, 2_500);

  assert.equal(await handleRefundProcessed(firstRefund), true);
  assert.equal(await handleRefundProcessed(firstRefund), true);
  assert.equal(await prisma.paystackRefund.count({ where: { invoiceId: idempotentInvoice.id } }), 1);

  assert.equal(await handleRefundProcessed(processedRefund(
    `refund-final-${testRunId}`,
    idempotentInvoice.reference,
    7_500,
  )), true);
  assert.deepEqual(
    await prisma.invoice.findUnique({ where: { id: idempotentInvoice.id }, select: { status: true } }),
    { status: "refunded" },
  );

  const concurrentInvoice = await createPaidInvoice(createdUser.id, `refund-concurrent-${testRunId}`, 10_000);
  createdInvoiceIds.push(concurrentInvoice.id);
  const concurrentResults = await Promise.allSettled([
    handleRefundProcessed(processedRefund(`refund-race-a-${testRunId}`, concurrentInvoice.reference, 6_000)),
    handleRefundProcessed(processedRefund(`refund-race-b-${testRunId}`, concurrentInvoice.reference, 6_000)),
  ]);
  assert.equal(concurrentResults.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(concurrentResults.filter((result) => result.status === "rejected").length, 1);
  assert.equal(
    (await prisma.paystackRefund.aggregate({ where: { invoiceId: concurrentInvoice.id }, _sum: { amount: true } }))._sum.amount,
    6_000,
  );
  assert.deepEqual(
    await prisma.invoice.findUnique({ where: { id: concurrentInvoice.id }, select: { status: true } }),
    { status: "partially_refunded" },
  );

  const failureInvoice = await createPaidInvoice(createdUser.id, `refund-rejection-${testRunId}`, 10_000);
  createdInvoiceIds.push(failureInvoice.id);
  await assert.rejects(
    handleRefundProcessed(processedRefund(`refund-currency-${testRunId}`, failureInvoice.reference, 100, "EUR")),
    /currency does not match/,
  );
  await assert.rejects(
    handleRefundProcessed(processedRefund(`refund-excess-${testRunId}`, failureInvoice.reference, 10_001)),
    /cannot exceed the invoice total/,
  );
  assert.equal(await prisma.paystackRefund.count({ where: { invoiceId: failureInvoice.id } }), 0);
  assert.deepEqual(
    await prisma.invoice.findUnique({ where: { id: failureInvoice.id }, select: { status: true } }),
    { status: "paid" },
  );

  const missingInvoiceReference = `refund-missing-${testRunId}`;
  await assert.rejects(
    handleRefundProcessed(processedRefund(`refund-unmatched-${testRunId}`, missingInvoiceReference, 100)),
    /no matching SkillOS invoice/,
  );
});
