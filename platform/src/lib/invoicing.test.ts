import assert from "node:assert/strict";
import test from "node:test";
import { generateInvoicePdf, generateInvoiceText, type InvoiceDocumentFields } from "./invoicing";

const invoice: InvoiceDocumentFields = {
  id: "invoice-test-id",
  reference: "INV-2026-001",
  plan: "pro",
  interval: "monthly",
  subtotal: 1200,
  tax: 192,
  total: 1392,
  currency: "KES",
  issuedAt: new Date("2026-10-22T23:30:00.000Z"),
  periodStart: new Date("2026-10-01T00:00:00.000Z"),
  periodEnd: new Date("2026-11-01T00:00:00.000Z"),
};

test("invoice text uses stable UTC dates and does not claim an unrecorded payment method", () => {
  const text = generateInvoiceText(invoice);

  assert.match(text, /Issued: 2026-10-22/);
  assert.match(text, /Period: 2026-10-01 to 2026-11-01/);
  assert.match(text, /TOTAL: KES 13\.92/);
  assert.doesNotMatch(text, /Payment Method: Paystack/);
});

test("invoice text and PDF expose only provider-confirmed refund records", () => {
  const refundedInvoice = {
    ...invoice,
    status: "partially_refunded",
    refunds: [{
      refundReference: "REF-123",
      amount: 250,
      currency: "KES",
      providerProcessedAt: new Date("2026-10-22T12:00:00.000Z"),
    }],
  };

  const text = generateInvoiceText(refundedInvoice);
  const pdf = generateInvoicePdf(refundedInvoice).toString("ascii");

  assert.match(text, /Status: partially refunded/);
  assert.match(text, /REF-123: KES 2\.50 on 2026-10-22/);
  assert.match(text, /Total refunded: KES 2\.50/);
  assert.match(pdf, /REF-123: KES 2\.50 on 2026-10-22/);
});

test("invoice PDF contains valid object offsets and escapes user-controlled text", () => {
  const pdf = generateInvoicePdf({ ...invoice, reference: "INV(1)\\sample\r\nheader" });
  const contents = pdf.toString("ascii");
  const crossReferenceOffset = Number(contents.match(/startxref\n(\d+)\n%%EOF/)?.[1]);

  assert.ok(Number.isInteger(crossReferenceOffset));
  assert.equal(pdf.subarray(crossReferenceOffset, crossReferenceOffset + 4).toString("ascii"), "xref");
  assert.match(contents, /INV\\\(1\\\)\\\\sample header/);
  assert.match(contents, /\/Type \/Catalog/);
  assert.match(contents, /\/BaseFont \/Helvetica/);

  const crossReferenceRows = contents.slice(crossReferenceOffset).split("\n").slice(3, 8);
  for (let index = 0; index < crossReferenceRows.length; index += 1) {
    const objectOffset = Number(crossReferenceRows[index].slice(0, 10));
    assert.ok(Number.isInteger(objectOffset));
    assert.ok(contents.startsWith(`${index + 1} 0 obj\n`, objectOffset));
  }
});
