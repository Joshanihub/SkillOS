"use client";

import { useEffect, useState } from "react";
import styles from "./Subscription.module.css";

interface InvoiceSummary {
  id: string;
  reference: string;
  plan: string;
  interval: string;
  amount: number;
  currency: string;
  status: string;
  issuedAt: string;
  periodStart: string;
  periodEnd: string;
  downloadFormats: { pdf: string; text: string };
}

interface InvoicePage {
  invoices: InvoiceSummary[];
  pagination: { total: number; limit: number; hasMore: boolean };
}

const INVOICE_PAGE_SIZE = 10;

function formatInvoiceAmount(amountMinorUnits: number, currency: string): string {
  try {
    const currencyFormatter = new Intl.NumberFormat("en", { style: "currency", currency });
    const fractionDigits = currencyFormatter.resolvedOptions().maximumFractionDigits ?? 2;
    const minorUnitScale = 10 ** fractionDigits;
    return currencyFormatter.format(amountMinorUnits / minorUnitScale);
  } catch {
    return `${currency} ${amountMinorUnits}`;
  }
}

function formatInvoiceDate(isoDate: string): string {
  const parsedDate = new Date(isoDate);
  if (Number.isNaN(parsedDate.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(parsedDate);
}

export function InvoiceHistoryPanel() {
  const [invoices, setInvoices] = useState<InvoiceSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`/api/billing/invoices?limit=${INVOICE_PAGE_SIZE}&offset=0`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const page = await response.json() as InvoicePage & { error?: string };
        if (!response.ok || !Array.isArray(page.invoices) || typeof page.pagination?.hasMore !== "boolean") {
          throw new Error(page.error || "Invoice history could not be loaded.");
        }
        return page;
      })
      .then((page) => {
        setInvoices(page.invoices);
        setHasMore(page.pagination.hasMore);
      })
      .catch((loadError: unknown) => {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : "Invoice history could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [retryCount]);

  async function loadMoreInvoices(): Promise<void> {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    setError(null);
    try {
      const response = await fetch(`/api/billing/invoices?limit=${INVOICE_PAGE_SIZE}&offset=${invoices.length}`, { cache: "no-store" });
      const page = await response.json() as InvoicePage & { error?: string };
      if (!response.ok || !Array.isArray(page.invoices) || typeof page.pagination?.hasMore !== "boolean") {
        throw new Error(page.error || "More invoices could not be loaded.");
      }
      setInvoices((current) => {
        const knownIds = new Set(current.map((invoice) => invoice.id));
        return [...current, ...page.invoices.filter((invoice) => !knownIds.has(invoice.id))];
      });
      setHasMore(page.pagination.hasMore);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "More invoices could not be loaded.");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section className={styles.currentPlanCard} aria-labelledby="invoice-history-title">
      <div className={styles.planCardTop}>
        <div>
          <h2 id="invoice-history-title">Invoices</h2>
          <p className={styles.planDescription}>Invoices are generated from recorded billing transactions and can be downloaded as PDF or text.</p>
        </div>
        {error && !loading && (
          <button type="button" className="btn btn--secondary" onClick={() => setRetryCount((count) => count + 1)}>
            Retry invoices
          </button>
        )}
      </div>

      {loading ? (
        <p role="status" aria-live="polite">Loading invoices…</p>
      ) : error && invoices.length === 0 ? (
        <p role="alert">{error}</p>
      ) : invoices.length === 0 ? (
        <p>No invoices are recorded for this account yet.</p>
      ) : (
        <>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "var(--space-3)" }}>
            {invoices.map((invoice) => (
              <li key={invoice.id} className={styles.telemetryItem}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "var(--space-3)" }}>
                  <div>
                    <strong>{invoice.reference}</strong>
                    <div className={styles.planDescription}>
                      {invoice.plan} · {invoice.interval} · <time dateTime={invoice.issuedAt}>{formatInvoiceDate(invoice.issuedAt)}</time>
                    </div>
                    <div className={styles.planDescription}>
                      {formatInvoiceAmount(invoice.amount, invoice.currency)} · {invoice.status}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)" }}>
                    <a href={invoice.downloadFormats.pdf} className="btn btn--secondary btn--sm" aria-label={`Download PDF invoice ${invoice.reference}`}>PDF</a>
                    <a href={invoice.downloadFormats.text} className="btn btn--secondary btn--sm" aria-label={`Download text invoice ${invoice.reference}`}>Text</a>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {error && <p role="alert">{error} Previously loaded invoices remain available.</p>}
          {hasMore && (
            <button type="button" className="btn btn--secondary" onClick={() => void loadMoreInvoices()} disabled={loadingMore} style={{ marginTop: "var(--space-4)" }}>
              {loadingMore ? "Loading more invoices…" : "Load more invoices"}
            </button>
          )}
        </>
      )}
    </section>
  );
}
