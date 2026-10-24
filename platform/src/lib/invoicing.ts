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

export interface InvoiceDocumentFields {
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
  status?: string;
  refunds?: Array<{ refundReference: string; amount: number; currency: string; providerProcessedAt: Date | null }>;
}

const PDF_PAGE_WIDTH = 612;
const PDF_PAGE_HEIGHT = 792;
const PDF_LEFT_MARGIN = 48;
const PDF_TOP_MARGIN = 744;
const PDF_BOTTOM_MARGIN = 48;
const PDF_LINE_LEADING = 16;
const PDF_FONT_SIZE = 11;
const PDF_LINE_MAX_CHARACTERS = 86;
const DEFAULT_CURRENCY_FRACTION_DIGITS = 2;
const PDF_LINES_PER_PAGE = Math.floor((PDF_TOP_MARGIN - PDF_BOTTOM_MARGIN) / PDF_LINE_LEADING) + 1;

/**
 * Create an invoice record in the database.
 * Returns the created invoice.
 */
export async function createInvoice(data: InvoiceData) {
  const subtotal = data.amount;
  const tax = data.taxRate ? Math.round(subtotal * data.taxRate) : null;
  const total = tax === null ? subtotal : subtotal + tax;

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
    include: {
      refunds: {
        where: { status: "processed" },
        orderBy: { recordedAt: "asc" },
        select: { refundReference: true, amount: true, currency: true, providerProcessedAt: true },
      },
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
function formatInvoiceDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function invoiceLines(invoice: InvoiceDocumentFields): string[] {
  const formatCurrency = (minorUnits: number, currency: string): string => {
    let fractionDigits = DEFAULT_CURRENCY_FRACTION_DIGITS;
    try {
      fractionDigits = new Intl.NumberFormat("en", { style: "currency", currency })
        .resolvedOptions()
        .maximumFractionDigits ?? DEFAULT_CURRENCY_FRACTION_DIGITS;
    } catch {
      // Preserve deterministic output for historical rows with invalid currency codes.
    }
    const minorUnitScale = 10 ** fractionDigits;
    return `${currency} ${(minorUnits / minorUnitScale).toFixed(fractionDigits)}`;
  };

  const planTitle = `${invoice.plan.charAt(0).toUpperCase() + invoice.plan.slice(1)} Plan (${invoice.interval})`;

  return [
    "INVOICE",
    "SkillOS Labs Inc",
    "",
    `Invoice #: ${invoice.reference}`,
    `Issued: ${formatInvoiceDate(invoice.issuedAt)}`,
    `Period: ${formatInvoiceDate(invoice.periodStart)} to ${formatInvoiceDate(invoice.periodEnd)}`,
    ...(invoice.status ? [`Status: ${invoice.status.replaceAll("_", " ")}`] : []),
    "",
    "ITEM DESCRIPTION",
    planTitle,
    `Subtotal: ${formatCurrency(invoice.subtotal, invoice.currency)}`,
    "",
    ...(invoice.tax !== null
      ? [
          `Tax (${invoice.subtotal === 0 ? "0.00" : ((invoice.tax / invoice.subtotal) * 100).toFixed(2)}%): ${formatCurrency(invoice.tax, invoice.currency)}`,
        ]
      : []),
    `TOTAL: ${formatCurrency(invoice.total, invoice.currency)}`,
    ...(invoice.refunds && invoice.refunds.length > 0
      ? [
          "",
          "PROCESSED REFUNDS",
          ...invoice.refunds.map((refund) =>
            `${refund.refundReference}: ${formatCurrency(refund.amount, refund.currency)}${refund.providerProcessedAt ? ` on ${formatInvoiceDate(refund.providerProcessedAt)}` : ""}`,
          ),
          `Total refunded: ${formatCurrency(invoice.refunds.reduce((sum, refund) => sum + refund.amount, 0), invoice.currency)}`,
        ]
      : []),
    "",
    `Invoice ID: ${invoice.id}`,
    "",
    "Questions? Contact SkillOS support at https://founderskillos.xyz/support",
  ];
}

/**
 * Generate a plain-text invoice representation with timezone-stable dates.
 */
export function generateInvoiceText(invoice: InvoiceDocumentFields): string {
  return invoiceLines(invoice).join("\n");
}

function escapePdfText(value: string): string {
  return value.replace(/([\\()])/g, "\\$1");
}

function toPdfAscii(value: string): string {
  return value
    .replace(/[\r\n\t]/g, " ")
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "?");
}

function wrapPdfText(value: string): string[] {
  const words = toPdfAscii(value).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    if (word.length > PDF_LINE_MAX_CHARACTERS) {
      if (line) lines.push(line);
      line = "";
      for (let offset = 0; offset < word.length; offset += PDF_LINE_MAX_CHARACTERS) {
        lines.push(word.slice(offset, offset + PDF_LINE_MAX_CHARACTERS));
      }
      continue;
    }

    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > PDF_LINE_MAX_CHARACTERS) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }

  if (line) lines.push(line);
  return lines;
}

function buildPdfDocument(pageContents: string[]): Buffer {
  const fontObjectId = 3;
  const firstPageObjectId = 4;
  const pageObjectIds = pageContents.map((_, pageIndex) => firstPageObjectId + pageIndex * 2);
  const pageReferences = pageObjectIds.map((objectId) => `${objectId} 0 R`).join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageReferences}] /Count ${pageContents.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...pageContents.flatMap((content, pageIndex) => {
      const pageObjectId = pageObjectIds[pageIndex];
      const contentObjectId = pageObjectId + 1;
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_WIDTH} ${PDF_PAGE_HEIGHT}] /Resources << /Font << /F1 ${fontObjectId} 0 R >> >> /Contents ${contentObjectId} 0 R >>`,
        `<< /Length ${Buffer.byteLength(content, "ascii")} >>\nstream\n${content}endstream`,
      ];
    }),
  ];

  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n%SkillOS Invoice\n", "ascii")];
  const offsets: number[] = [0];
  let byteLength = chunks[0].length;

  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(byteLength);
    const objectBytes = Buffer.from(`${index + 1} 0 obj\n${objects[index]}\nendobj\n`, "ascii");
    chunks.push(objectBytes);
    byteLength += objectBytes.length;
  }

  const crossReferenceOffset = byteLength;
  const crossReference = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.slice(1).map((offset) => `${offset.toString().padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(crossReferenceOffset),
    "%%EOF",
    "",
  ].join("\n");
  chunks.push(Buffer.from(crossReference, "ascii"));
  return Buffer.concat(chunks);
}

/**
 * Render a one-page, dependency-free PDF from a persisted invoice.
 * Non-ASCII glyphs are replaced with '?' because the built-in Helvetica font
 * has no embedded Unicode font; invoice IDs and values remain safely escaped.
 */
export function generateInvoicePdf(invoice: InvoiceDocumentFields): Buffer {
  const lines = invoiceLines(invoice).flatMap(wrapPdfText);
  const pageContents: string[] = [];
  for (let start = 0; start < lines.length; start += PDF_LINES_PER_PAGE) {
    const pageLines = lines.slice(start, start + PDF_LINES_PER_PAGE);
    pageContents.push([
      "BT",
      `/F1 ${PDF_FONT_SIZE} Tf`,
      `${PDF_LEFT_MARGIN} ${PDF_TOP_MARGIN} Td`,
      `${PDF_LINE_LEADING} TL`,
      ...pageLines.map((line) => `(${escapePdfText(line)}) Tj T*`),
      "ET",
      "",
    ].join("\n"));
  }

  return buildPdfDocument(pageContents.length > 0 ? pageContents : ["BT\nET\n"]);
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
