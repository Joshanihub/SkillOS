/**
 * /dashboard/billing — Billing Dashboard
 *
 * Server component. Shows:
 * - Current plan + billing cycle + next renewal date
 * - Cancel-at-period-end warning if active
 * - "Manage Billing" button → Stripe Customer Portal
 * - "Upgrade" button → Stripe Checkout (for free users)
 * - Last 5 invoices pulled from Stripe API
 *
 * If STRIPE_SECRET_KEY is not set, shows a graceful "not configured" card
 * so the page never crashes in development.
 */

import { Metadata } from "next";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
import Link from "next/link";
import Stripe from "stripe";

export const metadata: Metadata = { title: "Billing — Dashboard — SkillOS" };

// ── Types ─────────────────────────────────────────────────────────────────────

interface Invoice {
  id:       string;
  number:   string | null;
  amount:   number;  // in pence/cents
  currency: string;
  status:   string | null;
  date:     number;  // Unix timestamp
  pdf:      string | null;
  url:      string | null;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const PLAN_DETAILS: Record<string, { label: string; color: string; features: string[] }> = {
  free: {
    label: "Free",
    color: "#a8a29e",
    features: ["50 activations / day", "1 API key", "Ordinary skills only"],
  },
  pro: {
    label: "Pro",
    color: "#e8601f",
    features: ["500 activations / day", "5 API keys", "All skill tiers", "Priority support"],
  },
  team: {
    label: "Team",
    color: "#a78bfa",
    features: ["5,000 activations / day", "25 API keys", "All tiers + pooled quota", "Custom connectors"],
  },
  enterprise: {
    label: "Enterprise",
    color: "#60a5fa",
    features: ["Unlimited", "Unlimited keys", "SLA + dedicated support", "Custom deployment"],
  },
};

function formatCurrency(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style:    "currency",
    currency: currency.toUpperCase(),
  }).format(amount / 100);
}

function formatDate(unix: number): string {
  return new Date(unix * 1000).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric",
  });
}

async function getInvoices(customerId: string): Promise<Invoice[]> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return [];

  try {
    const stripe   = new Stripe(key, { apiVersion: "2026-07-29.dahlia" });
    const invoices = await stripe.invoices.list({ customer: customerId, limit: 5 });
    return invoices.data.map(inv => ({
      id:       inv.id,
      number:   inv.number,
      amount:   inv.amount_paid,
      currency: inv.currency,
      status:   inv.status,
      date:     inv.created,
      pdf:      inv.invoice_pdf ?? null,
      url:      inv.hosted_invoice_url ?? null,
    }));
  } catch {
    return [];
  }
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ success?: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { success } = await searchParams;

  const subscription = await prisma.subscription.findUnique({
    where:  { userId: session.user.id },
    select: {
      plan:                  true,
      status:                true,
      currentPeriodEnd:      true,
      cancelAtPeriodEnd:     true,
      paymentCustomerId:     true,
      paymentSubscriptionId: true,
    },
  });

  const plan      = subscription?.plan ?? "free";
  const planInfo  = PLAN_DETAILS[plan] ?? PLAN_DETAILS.free;
  const isPaid    = plan !== "free";
  const isStripeConfigured = !!process.env.STRIPE_SECRET_KEY;

  const invoices = subscription?.paymentCustomerId
    ? await getInvoices(subscription.paymentCustomerId)
    : [];

  return (
    <div className="container section" style={{ maxWidth: 860 }}>
      {/* Success banner */}
      {success === "1" && (
        <div style={{
          background: "#10b98120", border: "1px solid #10b98140",
          borderRadius: "var(--radius-lg)", padding: "var(--space-4) var(--space-5)",
          marginBottom: "var(--space-8)", display: "flex", alignItems: "center", gap: "var(--space-3)",
          color: "#10b981", fontWeight: 600,
        }}>
          🎉 Payment successful! Your plan has been upgraded. Changes take effect immediately.
        </div>
      )}

      <div style={{ marginBottom: "var(--space-8)" }}>
        <h1 style={{ marginBottom: "var(--space-2)" }}>Billing</h1>
        <p style={{ color: "var(--text-secondary)" }}>Manage your plan, payment method, and invoices.</p>
      </div>

      {/* Current plan card */}
      <div className="card" style={{ borderTop: `3px solid ${planInfo.color}`, marginBottom: "var(--space-6)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "var(--space-4)" }}>
          <div>
            <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "var(--space-2)" }}>
              Current Plan
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", marginBottom: "var(--space-4)" }}>
              <span style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-2xl)", fontWeight: 900 }}>{planInfo.label}</span>
              {subscription?.status && (
                <span className="badge" style={{
                  background: subscription.status === "active" ? "#10b98120" : "#ef444420",
                  color: subscription.status === "active" ? "#10b981" : "#ef4444",
                  borderColor: subscription.status === "active" ? "#10b98140" : "#ef444440",
                  textTransform: "capitalize",
                }}>
                  {subscription.status.replace("_", " ")}
                </span>
              )}
            </div>

            <ul style={{ margin: 0, paddingLeft: "var(--space-5)", fontSize: "var(--text-sm)", color: "var(--text-secondary)", lineHeight: 2 }}>
              {planInfo.features.map(f => <li key={f}>{f}</li>)}
            </ul>

            {subscription?.currentPeriodEnd && isPaid && (
              <div style={{ marginTop: "var(--space-4)", fontSize: "var(--text-sm)", color: "var(--text-tertiary)" }}>
                {subscription.cancelAtPeriodEnd
                  ? `⚠️ Cancels on ${formatDate(Math.floor(subscription.currentPeriodEnd.getTime() / 1000))}`
                  : `Renews on ${formatDate(Math.floor(subscription.currentPeriodEnd.getTime() / 1000))}`}
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", minWidth: 160 }}>
            {isPaid && isStripeConfigured ? (
              <ManageBillingButton />
            ) : plan === "free" ? (
              <Link href="/pricing" className="btn btn--primary" id="billing-upgrade-btn">
                Upgrade Plan
              </Link>
            ) : null}

            {!isStripeConfigured && (
              <div style={{ fontSize: "var(--text-xs)", color: "var(--text-tertiary)", padding: "var(--space-3)", background: "var(--surface-2)", borderRadius: "var(--radius-md)" }}>
                💡 Add <code>STRIPE_SECRET_KEY</code> to <code>.env.local</code> to enable billing management.
              </div>
            )}
          </div>
        </div>

        {/* Cancel warning */}
        {subscription?.cancelAtPeriodEnd && (
          <div style={{ marginTop: "var(--space-5)", padding: "var(--space-4)", background: "#f59e0b10", border: "1px solid #f59e0b30", borderRadius: "var(--radius-md)" }}>
            <div style={{ fontWeight: 700, color: "#f59e0b", marginBottom: "var(--space-1)" }}>⚠️ Scheduled to cancel</div>
            <p style={{ margin: 0, fontSize: "var(--text-sm)", color: "var(--text-secondary)" }}>
              Your subscription will cancel at the end of the billing period. You'll keep access until then.
              Click "Manage Billing" to resume your subscription.
            </p>
          </div>
        )}
      </div>

      {/* Invoice history */}
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "var(--space-5) var(--space-6)", borderBottom: "1px solid var(--surface-2)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ fontSize: "var(--text-base)", margin: 0 }}>Invoice History</h2>
          {invoices.length > 0 && <span style={{ fontSize: "var(--text-sm)", color: "var(--text-tertiary)" }}>Last {invoices.length} invoices</span>}
        </div>

        {invoices.length === 0 ? (
          <div style={{ padding: "var(--space-10)", textAlign: "center" }}>
            <div style={{ fontSize: "2rem", marginBottom: "var(--space-3)" }}>📄</div>
            <p style={{ color: "var(--text-secondary)", margin: 0, fontSize: "var(--text-sm)" }}>
              {isPaid
                ? "No invoices yet. Your first invoice will appear here after your next billing date."
                : "Upgrade to a paid plan to see invoices here."}
            </p>
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--text-sm)" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--surface-2)" }}>
                {["Invoice", "Date", "Amount", "Status", ""].map(h => (
                  <th key={h} style={{ textAlign: "left", padding: "var(--space-3) var(--space-5)", fontWeight: 600, color: "var(--text-tertiary)", fontSize: "var(--text-xs)", textTransform: "uppercase" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {invoices.map(inv => (
                <tr key={inv.id} style={{ borderBottom: "1px solid var(--surface-2)" }}>
                  <td style={{ padding: "var(--space-4) var(--space-5)", fontFamily: "var(--font-mono)", color: "var(--text-secondary)", fontSize: "var(--text-xs)" }}>
                    {inv.number ?? inv.id.slice(0, 12)}
                  </td>
                  <td style={{ padding: "var(--space-4) var(--space-5)" }}>{formatDate(inv.date)}</td>
                  <td style={{ padding: "var(--space-4) var(--space-5)", fontWeight: 600 }}>
                    {formatCurrency(inv.amount, inv.currency)}
                  </td>
                  <td style={{ padding: "var(--space-4) var(--space-5)" }}>
                    <span className="badge" style={{
                      background: inv.status === "paid" ? "#10b98120" : "#ef444420",
                      color: inv.status === "paid" ? "#10b981" : "#ef4444",
                      borderColor: inv.status === "paid" ? "#10b98140" : "#ef444440",
                      textTransform: "capitalize",
                    }}>
                      {inv.status}
                    </span>
                  </td>
                  <td style={{ padding: "var(--space-4) var(--space-5)", textAlign: "right" }}>
                    {inv.pdf && (
                      <a href={inv.pdf} target="_blank" rel="noopener noreferrer" className="btn btn--ghost btn--sm">
                        PDF ↗
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Upgrade prompt for free users */}
      {plan === "free" && (
        <div className="card" style={{ marginTop: "var(--space-6)", textAlign: "center", padding: "var(--space-10)", background: "linear-gradient(135deg, var(--surface-1) 0%, var(--accent)08 100%)", borderColor: "var(--accent)30" }}>
          <div style={{ fontFamily: "var(--font-display)", fontSize: "var(--text-xl)", fontWeight: 900, marginBottom: "var(--space-3)" }}>
            Ready to unlock the full registry?
          </div>
          <p style={{ color: "var(--text-secondary)", marginBottom: "var(--space-6)", maxWidth: "48ch", marginInline: "auto" }}>
            Pro gives you 500 activations/day, all skill tiers (Tier 0–3), and 5 API keys.
          </p>
          <Link href="/pricing" className="btn btn--primary btn--lg" id="billing-free-upgrade-btn">
            See Plans & Pricing →
          </Link>
        </div>
      )}
    </div>
  );
}

// ── Client component for portal button ───────────────────────────────────────
// Kept inline to avoid a separate file; could be extracted if needed.

function ManageBillingButton() {
  // This needs to be a client component to handle the fetch + redirect.
  // We use a plain anchor here to a dedicated client page that does the redirect.
  // The portal session URL must be created server-side per-request.
  return (
    <a href="/dashboard/billing/portal" className="btn btn--secondary" id="billing-manage-btn">
      Manage Billing ↗
    </a>
  );
}
