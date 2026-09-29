/**
 * GET /api/billing/invoices
 *
 * Returns paginated invoice history for the authenticated user from
 * their payment provider (Stripe only for now; Paystack has no invoice API).
 *
 * Query params:
 *   limit   - number of invoices to return (default 10, max 100)
 *   starting_after - Stripe invoice ID for cursor-based pagination
 *
 * Response shape:
 *   { invoices: Invoice[], hasMore: boolean }
 *
 * where Invoice is:
 *   { id, number, status, amountPaid, currency, created, hostedInvoiceUrl, invoicePdf }
 *
 * Auth: session cookie required.
 * Errors:
 *   401  - Unauthenticated
 *   404  - No Stripe billing account found
 *   503  - Billing not configured in this environment
 */

import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 10;

function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set.");
  return new Stripe(key, { apiVersion: "2026-08-26.dahlia" });
}

export interface InvoiceLine {
  id: string;
  number: string | null;
  status: string | null;
  /** Amount paid in minor currency units (e.g. cents) */
  amountPaid: number;
  /** ISO 4217 currency code (lowercase) */
  currency: string;
  /** Unix timestamp of invoice creation */
  created: number;
  hostedInvoiceUrl: string | null;
  invoicePdf: string | null;
  description: string | null;
}

export async function GET(req: NextRequest) {
  // ── 1. Authenticate ───────────────────────────────────────────────────────
  let session;
  try {
    session = await auth();
  } catch {
    session = null;
  }

  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Unauthorized", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  // ── 2. Check Stripe is configured ─────────────────────────────────────────
  if (!process.env.STRIPE_SECRET_KEY) {
    return NextResponse.json(
      { error: "Billing is not configured in this environment", code: "BILLING_DISABLED" },
      { status: 503 },
    );
  }

  // ── 3. Resolve Stripe customer ID ─────────────────────────────────────────
  const subscription = await prisma.subscription.findUnique({
    where: { userId: session.user.id },
    select: { paymentCustomerId: true, paymentProvider: true },
  });

  if (!subscription?.paymentCustomerId || subscription.paymentProvider !== "stripe") {
    return NextResponse.json(
      {
        error: "No Stripe billing account found. Invoices are only available for Stripe subscriptions.",
        code: "NO_STRIPE_ACCOUNT",
      },
      { status: 404 },
    );
  }

  // ── 4. Parse pagination params ─────────────────────────────────────────────
  const url = new URL(req.url);
  const rawLimit = parseInt(url.searchParams.get("limit") ?? String(DEFAULT_LIMIT), 10);
  const limit = isNaN(rawLimit) ? DEFAULT_LIMIT : Math.min(Math.max(rawLimit, 1), MAX_LIMIT);
  const startingAfter = url.searchParams.get("starting_after") ?? undefined;

  // ── 5. Fetch from Stripe ───────────────────────────────────────────────────
  try {
    const stripe = getStripe();

    const listParams: Stripe.InvoiceListParams = {
      customer: subscription.paymentCustomerId,
      limit,
    };
    if (startingAfter) {
      listParams.starting_after = startingAfter;
    }

    const invoiceList = await stripe.invoices.list(listParams);

    const invoices: InvoiceLine[] = invoiceList.data.map((inv) => ({
      id: inv.id ?? "",
      number: inv.number ?? null,
      status: inv.status ?? null,
      amountPaid: inv.amount_paid,
      currency: inv.currency,
      created: inv.created,
      hostedInvoiceUrl: (inv as Stripe.Invoice & { hosted_invoice_url?: string | null }).hosted_invoice_url ?? null,
      invoicePdf: (inv as Stripe.Invoice & { invoice_pdf?: string | null }).invoice_pdf ?? null,
      description: inv.description ?? null,
    }));

    return NextResponse.json({
      invoices,
      hasMore: invoiceList.has_more,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to retrieve invoices";
    console.error(`[Invoices] Error for user=${session.user.id}: ${message}\n`);
    return NextResponse.json(
      { error: message, code: "STRIPE_INVOICES_ERROR" },
      { status: 500 },
    );
  }
}
