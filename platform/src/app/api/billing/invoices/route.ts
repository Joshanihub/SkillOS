import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { listInvoicesForUser } from "@/lib/invoicing";

export const dynamic = "force-dynamic";

/**
 * GET /api/billing/invoices
 * Returns paginated list of invoices for the authenticated user.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await auth().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const limit = Math.min(parseInt(url.searchParams.get("limit") || "20"), 100);
    const offset = Math.max(0, parseInt(url.searchParams.get("offset") || "0"));

    const result = await listInvoicesForUser(session.user.id, { limit, offset });

    return NextResponse.json({
      invoices: result.invoices.map((invoice) => ({
        id: invoice.id,
        reference: invoice.reference,
        plan: invoice.plan,
        interval: invoice.interval,
        amount: invoice.total,
        currency: invoice.currency,
        status: invoice.status,
        issuedAt: invoice.issuedAt.toISOString(),
        periodStart: invoice.periodStart.toISOString(),
        periodEnd: invoice.periodEnd.toISOString(),
        downloadUrl: `/api/billing/invoices/${invoice.id}?format=text`,
        downloadFormat: "text",
      })),
      pagination: {
        total: result.total,
        limit,
        offset,
        hasMore: offset + limit < result.total,
      },
    });
  } catch (error) {
    console.error(`[Invoicing] List invoices failed userId=${session.user.id}\n`);
    return NextResponse.json(
      { error: "Failed to fetch invoices.", code: "INVOICES_FETCH_FAILED" },
      { status: 500 }
    );
  }
}
