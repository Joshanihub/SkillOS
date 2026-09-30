/**
 * SkillOS Labs Inc Invoicing System
 *
 * Handles invoice generation, PDF rendering, and delivery.
 * Invoices are stored in the database and optionally uploaded to CDN.
 */

import { prisma } from "@/lib/prisma";

export interface InvoiceData {
  userId: string;
  reference: string;
  plan: "pro" | "team";
  interval: "monthly" | "annual";
  amount: number; // minor currency unit
  currency: string;
  periodStart: Date;
  periodEnd: Date;
  taxRate?: number; // e.g., 0.16 for 16% VAT
}

/**
 * Create an invoice record in the database.
 * Returns the created invoice.
 */
export async function createInvoice(data: InvoiceData) {
  const subtotal = data.amount;
  const tax = data.taxRate ? Math.round(subtotal * data.taxRate) : null;
  const total = tax ? subtotal + tax : subtotal;

  const invoice = await prisma.invoice.create({
    data: {
      userId: data.userId,
      reference: data.reference,
      plan: data.plan,
      interval: data.interval,
      amount: data.amount,
      currency: data.currency,
      periodStart: data.periodStart,
      periodEnd: data.periodEnd,
      subtotal,
      tax,
      total,
      status: "issued",
    },
  });

  return invoice;
}

/**
 * Retrieve invoice by ID (with access control check).
 */
export async function getInvoiceForUser(invoiceId: string, userId: string) {
  return await prisma.invoice.findFirst({
    where: {
      id: invoiceId,
      userId,
    },
  });
}

/**
 * List invoices for a user with pagination.
 */
export async function listInvoicesForUser(userId: string, options?: { limit?: number; offset?: number }) {
  const limit = Math.min(options?.limit || 20, 100);
  const offset = options?.offset || 0;

  const [invoices, total] = await Promise.all([
    prisma.invoice.findMany({
      where: { userId },
      orderBy: { issuedAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.invoice.count({ where: { userId } }),
  ]);

  return { invoices, total, limit, offset };
}

/**
 * Generate a plain-text invoice representation.
 * Can be rendered to PDF or HTML.
 */
export function generateInvoiceText(invoice: {
  id: string;
  reference: string;
  plan: string;
  interval: string;
  subtotal: number;
  tax: number | null;
  total: number;
  currency: string;
  issuedAt: Date;
  periodStart: Date;
  periodEnd: Date;
}): string {
  const formatCurrency = (minorUnits: number, currency: string): string => {
    return `${currency} ${(minorUnits / 100).toFixed(2)}`;
  };

  const planTitle = `${invoice.plan.charAt(0).toUpperCase() + invoice.plan.slice(1)} Plan (${invoice.interval})`;

  return [
    "═══════════════════════════════════════════════════════════",
    "INVOICE",
    "SkillOS Labs Inc",
    "═══════════════════════════════════════════════════════════",
    "",
    `Invoice #: ${invoice.reference}`,
    `Issued: ${invoice.issuedAt.toLocaleDateString("en-US")}`,
    `Period: ${invoice.periodStart.toLocaleDateString("en-US")} to ${invoice.periodEnd.toLocaleDateString("en-US")}`,
    "",
    "───────────────────────────────────────────────────────────",
    "ITEM DESCRIPTION",
    "───────────────────────────────────────────────────────────",
    `${planTitle}                  ${formatCurrency(invoice.subtotal, invoice.currency)}`,
    "",
    ...(invoice.tax
      ? [
          `Tax (${((invoice.tax / invoice.subtotal) * 100).toFixed(2)}%)                            ${formatCurrency(invoice.tax, invoice.currency)}`,
          "",
        ]
      : []),
    "───────────────────────────────────────────────────────────",
    `TOTAL:                          ${formatCurrency(invoice.total, invoice.currency)}`,
    "───────────────────────────────────────────────────────────",
    "",
    "Payment Method: Paystack",
    `Invoice ID: ${invoice.id}`,
    "",
    "Thank you for your business!",
    "Questions? Contact billing@skillos.dev",
  ].join("\n");
}

/**
 * Mark invoice as sent via email.
 */
export async function markInvoiceEmailSent(invoiceId: string) {
  return await prisma.invoice.update({
    where: { id: invoiceId },
    data: { emailSentAt: new Date() },
  });
}

/**
 * Mark invoice as refunded.
 */
export async function markInvoiceRefunded(invoiceId: string) {
  return await prisma.invoice.update({
    where: { id: invoiceId },
    data: { status: "refunded" },
  });
}

/**
 * Find invoice by Paystack transaction reference.
 */
export async function getInvoiceByReference(reference: string) {
  return await prisma.invoice.findUnique({
    where: { reference },
  });
}
