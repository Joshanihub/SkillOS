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
    const limitParam = url.searchParams.get("limit") ?? "20";
    const offsetParam = url.searchParams.get("offset") ?? "0";
    if (!/^\d+$/.test(limitParam) || !/^\d+$/.test(offsetParam)) {
      return NextResponse.json({ error: "limit and offset must be non-negative integers.", code: "INVALID_PAGINATION" }, { status: 400 });
    }
    const limit = Number(limitParam);
    const offset = Number(offsetParam);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset)) {
      return NextResponse.json({ error: "limit must be 1–100 and offset must be a safe non-negative integer.", code: "INVALID_PAGINATION" }, { status: 400 });
    }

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
        downloadFormats: {
          pdf: `/api/billing/invoices/${invoice.id}?format=pdf`,
          text: `/api/billing/invoices/${invoice.id}?format=text`,
        },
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
