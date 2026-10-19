"use client";

import { FormEvent, useEffect, useState } from "react";
import { PLAN_IDS, type Plan } from "@/lib/plan-registry";

type FounderSubscriptionState = {
  founderAccess: { active: boolean; source: string; nonExpiring: boolean; assignedAt: string };
  billingSubscription: { plan: Plan; status: string; paymentProvider: string | null; currentPeriodStart: string | null; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean };
  selection: { selectedPlan: Plan; startsAt: string; endsAt: string | null; nonExpiring: boolean } | null;
  effectiveAccessPlan: Plan;
  accessSource: string;
  selectionActive: boolean;
  effectiveEntitlements: { accessLevels: string[]; quotas: { ordinary: number; premium: number }; source: string };
};

function asLocalDateTime(value: string | null | undefined): string {
  const date = value ? new Date(value) : new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export function FounderSubscriptionControls() {
  const [state, setState] = useState<FounderSubscriptionState | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<Plan>("enterprise");
  const [startsAt, setStartsAt] = useState(asLocalDateTime(new Date().toISOString()));
  const [endsAt, setEndsAt] = useState("");
  const [nonExpiring, setNonExpiring] = useState(true);
  const [reason, setReason] = useState("Founder plan selection for access testing");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadState() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/founder/subscription", { cache: "no-store" });
      const payload = await response.json() as FounderSubscriptionState | { error?: string };
      if (!response.ok || !("billingSubscription" in payload)) throw new Error("error" in payload ? payload.error : "Could not load founder subscription settings.");
      setState(payload);
      setSelectedPlan(payload.selection?.selectedPlan ?? payload.billingSubscription.plan);
      setStartsAt(asLocalDateTime(payload.selection?.startsAt));
      setEndsAt(payload.selection?.endsAt ? asLocalDateTime(payload.selection.endsAt) : "");
      setNonExpiring(payload.selection ? payload.selection.nonExpiring : true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load founder subscription settings.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadState(); }, []);

  async function saveSelection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/founder/subscription", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          selectedPlan,
          startsAt: new Date(startsAt).toISOString(),
          endsAt: nonExpiring ? null : new Date(endsAt).toISOString(),
          nonExpiring,
          reason,
        }),
      });
      const payload = await response.json() as { error?: string; effectiveAccessPlan?: Plan; selectionActive?: boolean };
      if (!response.ok) throw new Error(payload.error ?? "Founder plan selection could not be saved.");
      setMessage(`Saved ${selectedPlan}. Founder feature access remains active independently of this selection${payload.selectionActive ? "" : "; the selected plan is scheduled or expired"}.`);
      await loadState();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Founder plan selection could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  function extendThirtyDays() {
    const currentEnd = endsAt ? new Date(endsAt) : new Date();
    const base = currentEnd > new Date() ? currentEnd : new Date();
    base.setDate(base.getDate() + 30);
    setEndsAt(asLocalDateTime(base.toISOString()));
    setNonExpiring(false);
  }

  return (
    <section aria-labelledby="founder-subscription-heading" className="card" style={{ padding: "var(--space-6)", marginBottom: "var(--space-8)" }}>
      <h2 id="founder-subscription-heading">My founder access and plan selection</h2>
      {loading && <p role="status">Loading founder subscription settings…</p>}
      {error && <p role="alert" style={{ color: "var(--error, #b42318)" }}>{error} <button type="button" onClick={() => void loadState()}>Retry</button></p>}
      {message && <p role="status">{message}</p>}
      {state && <>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "var(--space-4)", marginBottom: "var(--space-5)" }}>
          <div><strong>Founder entitlement</strong><div>{state.founderAccess.active ? "Active · non-expiring" : "Unavailable"}</div><small>Source: persisted platform ownership</small></div>
          <div><strong>Purchased subscription</strong><div>{state.billingSubscription.plan} / {state.billingSubscription.status}</div><small>{state.billingSubscription.paymentProvider ? `Provider: ${state.billingSubscription.paymentProvider}` : "No billing provider attached"}{state.billingSubscription.cancelAtPeriodEnd ? " · scheduled to end" : ""}</small></div>
          <div><strong>Effective access plan</strong><div>{state.effectiveAccessPlan} · source: {state.accessSource.replaceAll("_", " ")}</div><small>Feature access levels: {state.effectiveEntitlements.accessLevels.join(", ")}</small></div>
        </div>
        <form onSubmit={saveSelection}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "var(--space-4)" }}>
            <label>Plan to display/test
              <select className="input" value={selectedPlan} onChange={(event) => setSelectedPlan(event.target.value as Plan)}>
                {PLAN_IDS.map((plan) => <option key={plan} value={plan}>{plan}</option>)}
              </select>
            </label>
            <label>Access selection starts
              <input className="input" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required />
            </label>
            {!nonExpiring && <label>Access selection ends
              <input className="input" type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} required />
            </label>}
          </div>
          <label style={{ display: "flex", gap: "var(--space-2)", alignItems: "center", marginTop: "var(--space-3)" }}>
            <input type="checkbox" checked={nonExpiring} onChange={(event) => setNonExpiring(event.target.checked)} />
            Non-expiring plan selection (stored with no end date)
          </label>
          {!nonExpiring && <button type="button" className="btn btn--secondary btn--sm" onClick={extendThirtyDays} style={{ marginTop: "var(--space-3)" }}>Extend selection by 30 days</button>}
          <label style={{ display: "block", marginTop: "var(--space-3)" }}>Reason for audit history
            <input className="input" value={reason} onChange={(event) => setReason(event.target.value)} minLength={10} maxLength={500} required />
          </label>
          <p role="note">Changing this selection never changes the purchased subscription, invoices, payments, or provider renewal. Founder feature access remains active even when the selected plan is Free or the selection date has ended.</p>
          <button type="submit" className="btn btn--primary" disabled={saving || loading || !startsAt || reason.trim().length < 10 || (!nonExpiring && !endsAt)}>{saving ? "Saving…" : "Save plan and access dates"}</button>
        </form>
      </>}
    </section>
  );
}
