"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { OPERATIONAL_ADMIN_CAPABILITIES, type OperationalAdminCapability } from "@/lib/platform-authorization";

interface Administrator {
  id: string;
  name: string | null;
  email: string | null;
  accountStatus: string;
  adminCapabilityGrants: Array<{ capability: string; createdAt: string; grantedById: string }>;
}

const capabilityDescriptions: Record<OperationalAdminCapability, string> = {
  "support.manage": "View and respond to customer support tickets.",
};

export function AdminCapabilityControls() {
  const [administrators, setAdministrators] = useState<Administrator[]>([]);
  const [userId, setUserId] = useState("");
  const [capability, setCapability] = useState<OperationalAdminCapability>(OPERATIONAL_ADMIN_CAPABILITIES[0]);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadAdministrators = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/capabilities", { cache: "no-store" });
      const payload = await response.json() as { administrators?: Administrator[]; error?: string };
      if (!response.ok || !payload.administrators) throw new Error(payload.error ?? "Could not load administrator permissions.");
      setAdministrators(payload.administrators);
      setUserId((current) => payload.administrators?.some((administrator) => administrator.id === current) ? current : payload.administrators?.[0]?.id ?? "");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load administrator permissions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadAdministrators(); }, [loadAdministrators]);

  const selectedAdministrator = useMemo(
    () => administrators.find((administrator) => administrator.id === userId) ?? null,
    [administrators, userId],
  );
  const isGranted = selectedAdministrator?.adminCapabilityGrants.some((grant) => grant.capability === capability) ?? false;

  async function saveGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAdministrator || saving || reason.trim().length < 10) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/capabilities", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId, capability, action: isGranted ? "revoke" : "grant", reason: reason.trim() }),
      });
      const payload = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !payload.success) throw new Error(payload.error ?? "Permission change was not saved.");
      setReason("");
      setMessage(`${capability} ${isGranted ? "revoked from" : "granted to"} ${selectedAdministrator.email ?? selectedAdministrator.name ?? "administrator"}.`);
      await loadAdministrators();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Permission change was not saved.");
    } finally {
      setSaving(false);
    }
  }

  return <section aria-label="Administrator capability assignments" className="card" style={{ marginTop: "var(--space-5)", padding: "var(--space-5)", maxWidth: 760 }}>
    <h2>Explicit capability grants</h2>
    {loading && <p role="status">Loading administrators…</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => void loadAdministrators()}>Retry</button></p>}
    {!loading && !error && administrators.length === 0 && <p>No operational administrators are currently configured.</p>}
    {message && <p role="status">{message}</p>}
    {selectedAdministrator && <form onSubmit={saveGrant}>
      <label>Administrator
        <select className="input" value={userId} onChange={(event) => setUserId(event.target.value)}>
          {administrators.map((administrator) => <option key={administrator.id} value={administrator.id}>
            {administrator.name || administrator.email || administrator.id}{administrator.accountStatus !== "active" ? ` (${administrator.accountStatus})` : ""}
          </option>)}
        </select>
      </label>
      <label style={{ display: "block", marginTop: "var(--space-3)" }}>Capability
        <select className="input" value={capability} onChange={(event) => setCapability(event.target.value as OperationalAdminCapability)}>
          {OPERATIONAL_ADMIN_CAPABILITIES.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
        </select>
      </label>
      <p>{capabilityDescriptions[capability]}</p>
      <p>Current assignment: <strong>{isGranted ? "Granted" : "Not granted"}</strong></p>
      <label style={{ display: "block" }}>Reason for this change
        <textarea className="input" minLength={10} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} required />
      </label>
      <button className="btn btn-primary" type="submit" disabled={saving || reason.trim().length < 10}>
        {saving ? "Saving…" : isGranted ? "Revoke capability" : "Grant capability"}
      </button>
    </form>}
  </section>;
}
