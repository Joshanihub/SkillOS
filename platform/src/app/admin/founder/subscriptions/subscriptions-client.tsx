"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { PLAN_IDS } from "@/lib/plan-registry";

type Override = {
  id: string; plan: string; kind: string; status: string; startsAt: string; endsAt: string;
  reason: string; customerDescription: string | null; createdAt: string; revokedAt: string | null; revokeReason: string | null;
};
type Customer = {
  id: string; name: string | null; email: string | null; githubHandle: string | null; role: string; createdAt: string;
  subscription: null | { plan: string; status: string; paymentProvider: string | null; paymentSubscriptionId: string | null; currentPeriodStart: string | null; currentPeriodEnd: string | null; billingInterval: string; cancelAtPeriodEnd: boolean };
  accessOverrides: Override[];
};
type CustomerResponse = { customers: Customer[]; page: number; pageSize: number; total: number };

const localDateTime = (): string => {
  const date = new Date(Date.now() + 60_000);
  date.setSeconds(0, 0);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export function FounderSubscriptions({ initialQuery = "" }: { initialQuery?: string }) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [plan, setPlan] = useState<(typeof PLAN_IDS)[number]>("pro");
  const [kind, setKind] = useState<"manual_extension" | "customer_offer">("manual_extension");
  const [startsAt, setStartsAt] = useState(localDateTime);
  const [endsAt, setEndsAt] = useState("");
  const [reason, setReason] = useState("");
  const [customerDescription, setCustomerDescription] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const activeLoad = useRef<AbortController | null>(null);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setPage(1);
      setQuery(queryInput.trim().slice(0, 100));
    }, 300);
    return () => window.clearTimeout(timeoutId);
  }, [queryInput]);

  const refresh = useCallback(async () => {
    activeLoad.current?.abort();
    const controller = new AbortController();
    activeLoad.current = controller;
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/founder/subscriptions?q=${encodeURIComponent(query)}&page=${page}`, { cache: "no-store", signal: controller.signal });
      const payload = await response.json() as CustomerResponse | { error?: string };
      if (controller.signal.aborted) return;
      if (!response.ok || !("customers" in payload)) throw new Error("error" in payload ? payload.error : "Could not load customer records.");
      setCustomers(payload.customers); setTotal(payload.total);
      setSelectedUserId((current) => payload.customers.some((customer) => customer.id === current)
        ? current
        : payload.customers[0]?.id ?? "");
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : "Could not load customer records.");
    } finally {
      if (activeLoad.current === controller) {
        activeLoad.current = null;
        setLoading(false);
      }
    }
  }, [query, page]);

  useEffect(() => {
    void refresh();
    return () => activeLoad.current?.abort();
  }, [refresh]);

  async function createGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError(""); setMessage("");
    const target = customers.find((customer) => customer.id === selectedUserId);
    if (!target || !window.confirm(`Apply this ${kind === "customer_offer" ? "customer offer" : "manual access extension"} to ${target.name ?? target.email ?? target.id}? This will not create a payment.`)) {
      setPending(false); return;
    }
    try {
      const response = await fetch("/api/founder/subscriptions", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId: selectedUserId, plan, kind, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(), reason, customerDescription: customerDescription || undefined, internalNote: internalNote || undefined }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not apply access grant.");
      setMessage("Access grant saved. Billing subscription and payment history were not changed.");
      setReason(""); setCustomerDescription(""); setInternalNote(""); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not apply access grant."); }
    finally { setPending(false); }
  }

  async function revokeGrant(override: Override) {
    const revocationReason = window.prompt("Reason for revoking this grant (10–1000 characters):")?.trim();
    if (!revocationReason || revocationReason.length < 10) return;
    if (!window.confirm("Revoke this access grant? The purchased subscription remains unchanged.")) return;
    setPending(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/founder/subscriptions/${encodeURIComponent(override.id)}`, {
        method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: revocationReason }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not revoke access grant.");
      setMessage("Access grant revoked. Billing records were not changed."); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not revoke access grant."); }
    finally { setPending(false); }
  }

  return <main style={{ padding: "32px clamp(16px, 4vw, 56px)", maxWidth: 1180, margin: "0 auto" }}>
    <p><a href="/admin/owner">← Founder Console</a></p>
    <h1>Customer subscriptions & access</h1>
    <p>Billing records are provider-owned. Manual access extensions and complimentary offers are separate, time-bounded records and never create a payment or invoice.</p>
    <label>Search customers <input value={queryInput} onChange={(event) => setQueryInput(event.target.value)} placeholder="Name, email, or GitHub handle" /></label>
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error} <button type="button" onClick={() => void refresh()} disabled={loading}>Retry</button></p>}
    <section aria-label="Customer records" style={{ marginBlock: 24 }}>
      {loading ? <p aria-live="polite">Loading customer records…</p> : customers.length === 0 ? <p>No customer records match this search.</p> : <>
        <label>Customer <select value={selectedUserId} onChange={(event) => setSelectedUserId(event.target.value)}>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name ?? customer.email ?? customer.id} {customer.email ? `· ${customer.email}` : ""}</option>)}</select></label>
        {customers.filter((customer) => customer.id === selectedUserId).map((customer) => <article key={customer.id} style={{ border: "1px solid var(--border-subtle)", borderRadius: 12, padding: 20, marginTop: 16 }}>
          <h2>{customer.name ?? "Unnamed account"}</h2><p>{customer.email ?? "No email"}{customer.githubHandle ? ` · GitHub @${customer.githubHandle}` : ""} · Role: {customer.role}</p>
          <p>Purchased plan: <strong>{customer.subscription?.plan ?? "free (no subscription row)"}</strong> · Status: {customer.subscription?.status ?? "not provisioned"} · Provider: {customer.subscription?.paymentProvider ?? "none"}</p>
          <p>Billing period: {customer.subscription?.currentPeriodStart ? new Date(customer.subscription.currentPeriodStart).toLocaleDateString() : "—"} to {customer.subscription?.currentPeriodEnd ? new Date(customer.subscription.currentPeriodEnd).toLocaleDateString() : "—"} · Renewal scheduled: {customer.subscription?.cancelAtPeriodEnd ? "no" : "provider-managed"}</p>
          <h3>Access grant history</h3>
          {customer.accessOverrides.length === 0 ? <p>No manual grants or offers.</p> : <ul>{customer.accessOverrides.map((override) => <li key={override.id}>
            {override.kind.replaceAll("_", " ")} · {override.plan} · {override.status} · {new Date(override.startsAt).toLocaleString()} → {new Date(override.endsAt).toLocaleString()} · {override.reason}
            {override.customerDescription && <p>Customer description: {override.customerDescription}</p>}
            {override.status !== "revoked" && <button type="button" disabled={pending} onClick={() => void revokeGrant(override)}>Revoke</button>}
          </li>)}</ul>}
        </article>)}
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 12 }}><button type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</button><span>Page {page} · {total} accounts</span><button type="button" disabled={page * 20 >= total || loading} onClick={() => setPage((current) => current + 1)}>Next</button></div>
      </>}
    </section>
    <section style={{ border: "1px solid var(--border-subtle)", borderRadius: 12, padding: 20 }}>
      <h2>Renew / extend access</h2><p>Access extension changes SkillOS effective plan only for the dates below. A real provider renewal must use the customer’s billing flow and confirmed webhook lifecycle.</p>
      <form onSubmit={(event) => void createGrant(event)} style={{ display: "grid", gap: 12, maxWidth: 650 }}>
        <label>Grant type <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}><option value="manual_extension">Manual access extension</option><option value="customer_offer">Complimentary customer offer</option></select></label>
        <label>Effective access plan <select value={plan} onChange={(event) => setPlan(event.target.value as typeof plan)}>{PLAN_IDS.map((planId) => <option key={planId} value={planId}>{planId}</option>)}</select></label>
        <label>Starts at <input type="datetime-local" required value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /></label>
        <label>Expires at <input type="datetime-local" required value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /></label>
        <label>Reason (internal audit) <textarea required minLength={10} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <label>Customer-visible description (optional) <input maxLength={500} value={customerDescription} onChange={(event) => setCustomerDescription(event.target.value)} /></label>
        <label>Internal note (optional) <textarea maxLength={2000} value={internalNote} onChange={(event) => setInternalNote(event.target.value)} /></label>
        <button type="submit" disabled={pending || loading || !selectedUserId || !endsAt}>{pending ? "Saving…" : "Confirm access grant"}</button>
      </form>
    </section>
  </main>;
}
