import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getInvoiceForUser, generateInvoicePdf, generateInvoiceText } from "@/lib/invoicing";

export const dynamic = "force-dynamic";

/**
 * GET /api/billing/invoices/[invoiceId]?format=text|pdf
 * Returns invoice in the requested format.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ invoiceId: string }> }
): Promise<NextResponse> {
  const { invoiceId } = await params;
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const invoice = await getInvoiceForUser(invoiceId, session.user.id);

    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found.", code: "NOT_FOUND" }, { status: 404 });
    }

    const format = new URL(request.url).searchParams.get("format") || "text";
    const safeReference = invoice.reference.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 100);

    if (format === "text") {
      const text = generateInvoiceText(invoice);
      return new NextResponse(text, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename="invoice-${safeReference}.txt"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    if (format === "pdf") {
      const pdf = generateInvoicePdf(invoice);
      return new NextResponse(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="invoice-${safeReference}.pdf"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return NextResponse.json(
      { error: "format must be 'text' or 'pdf'.", code: "INVALID_FORMAT" },
      { status: 400 }
    );
  } catch (error) {
    console.error(`[Invoicing] Fetch invoice failed invoiceId=${invoiceId} userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to fetch invoice.", code: "INVOICE_FETCH_FAILED" },
      { status: 500 }
    );
  }
}
