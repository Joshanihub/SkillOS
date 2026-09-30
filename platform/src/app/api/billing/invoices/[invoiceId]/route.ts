import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getInvoiceForUser, generateInvoiceText } from "@/lib/invoicing";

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

    if (format === "text") {
      const text = generateInvoiceText(invoice);
      return new NextResponse(text, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename="invoice-${invoice.reference}.txt"`,
        },
      });
    }

    if (format === "pdf") {
      // PDF generation to be implemented with puppeteer or pdfkit
      // For now, return error
      return NextResponse.json(
        {
          error: "PDF generation coming soon. Use format=text for now.",
          code: "PDF_NOT_READY",
        },
        { status: 503 }
      );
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
