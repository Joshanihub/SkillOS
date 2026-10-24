"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle, FloppyDisk, Warning } from "@phosphor-icons/react";
import styles from "./Subscription.module.css";

interface BillingSettingsResponse {
  billingContact?: { email?: string | null };
  preferences?: { quotaWarningEmail?: boolean };
}

export function BillingPreferencesPanel() {
  const [quotaWarningEmail, setQuotaWarningEmail] = useState(true);
  const [billingEmail, setBillingEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    fetch("/api/billing/portal/settings", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json() as BillingSettingsResponse & { error?: string };
        if (!response.ok) throw new Error(payload.error || "Billing preferences could not be loaded.");
        const enabled = payload.preferences?.quotaWarningEmail;
        if (typeof enabled !== "boolean") throw new Error("The billing preferences response was incomplete.");
        const email = payload.billingContact?.email;
        if (email !== null && typeof email !== "string") throw new Error("The billing contact response was incomplete.");
        return { enabled, email };
      })
      .then(({ enabled, email }) => {
        setQuotaWarningEmail(enabled);
        setBillingEmail(email);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(error instanceof Error ? error.message : "Billing preferences could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [retryCount]);

  async function savePreferences(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSaving(true);
    setSaved(false);
    setSaveError(null);
    try {
      const response = await fetch("/api/billing/portal/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferences: { quotaWarningEmail } }),
      });
      const payload = await response.json() as BillingSettingsResponse & { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok || typeof payload.preferences?.quotaWarningEmail !== "boolean") {
        throw new Error(payload.error || "The preference was not confirmed as saved.");
      }
      setQuotaWarningEmail(payload.preferences.quotaWarningEmail);
      setSaved(true);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Billing preferences could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={styles.currentPlanCard} aria-labelledby="billing-preferences-title">
      <div className={styles.planCardTop}>
        <div>
          <h2 id="billing-preferences-title">Billing notifications</h2>
          <p className={styles.planDescription}>
            Choose whether SkillOS emails you once when your account or a workspace you use first reaches 80% of its daily skill-activation quota. A workspace warning goes to the member whose activation crosses the threshold.
          </p>
          {billingEmail && <p className={styles.planDescription}>Notification address: {billingEmail}</p>}
        </div>
        {loadError && (
          <button type="button" className="btn btn--secondary" onClick={() => setRetryCount((count) => count + 1)} disabled={loading}>
            {loading ? "Retrying…" : "Retry preferences"}
          </button>
        )}
      </div>

      {loading ? (
        <p role="status" aria-live="polite">Loading saved notification preferences…</p>
      ) : loadError ? (
        <p role="alert">{loadError} The saved value was not changed.</p>
      ) : (
        <form onSubmit={savePreferences}>
          <label htmlFor="quota-warning-email" className={styles.featureItem} style={{ cursor: saving ? "wait" : "pointer" }}>
            <input
              id="quota-warning-email"
              type="checkbox"
              checked={quotaWarningEmail}
              onChange={(event) => {
                setQuotaWarningEmail(event.target.checked);
                setSaved(false);
                setSaveError(null);
              }}
              disabled={saving || (!billingEmail && !quotaWarningEmail)}
            />
            <span>Email me at the account address when the daily quota warning threshold is crossed.</span>
          </label>
          {!billingEmail && <p className={styles.planDescription}>Add an email address to your account before enabling quota warning emails.</p>}
          {saved && <p role="status" style={{ color: "var(--green, #15803d)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}><CheckCircle size={18} aria-hidden="true" /> Preference saved.</p>}
          {saveError && <p role="alert" style={{ color: "var(--error, #b91c1c)", display: "flex", alignItems: "center", gap: "var(--space-2)" }}><Warning size={18} aria-hidden="true" /> {saveError}</p>}
          <button type="submit" className="btn btn--secondary" disabled={saving || (!billingEmail && quotaWarningEmail)} style={{ marginTop: "var(--space-3)", display: "inline-flex", alignItems: "center", gap: "var(--space-2)" }}>
            <FloppyDisk size={18} aria-hidden="true" /> {saving ? "Saving…" : "Save notification preference"}
          </button>
        </form>
      )}
    </section>
  );
}
