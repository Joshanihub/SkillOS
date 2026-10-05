"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const CHANGE_TYPES = ["FEATURE", "FIX", "SECURITY", "BREAKING", "IMPROVEMENT", "GOVERNANCE", "DOCS"] as const;

/** Admin-only release-note authoring with server-side validation as the source of truth. */
export function ChangelogEntryForm(): React.JSX.Element {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [autoSyncing, setAutoSyncing] = useState(false);
  const [autoSyncMsg, setAutoSyncMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleAutoSync(): Promise<void> {
    if (autoSyncing) return;
    setAutoSyncing(true);
    setAutoSyncMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/changelog/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxCommits: 20 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Auto-sync failed.");
      setAutoSyncMsg(
        `Auto-sync complete: ${data.newEntriesCount} new entries added (${data.skippedCount} already recorded).`
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Auto-sync failed.");
    } finally {
      setAutoSyncing(false);
    }
  }

  async function submitEntry(form: HTMLFormElement): Promise<void> {
    const fields = new FormData(form);
    const affectedSections = String(fields.get("affectedSections") ?? "")
      .split(",").map((section) => section.trim()).filter(Boolean);
    const requestBody = {
      version: fields.get("version"),
      type: fields.get("type"),
      title: fields.get("title"),
      description: fields.get("description"),
      technicalDetails: String(fields.get("technicalDetails") ?? "").trim() || undefined,
      affectedSections,
      repairRef: String(fields.get("repairRef") ?? "").trim() || undefined,
      buildRef: String(fields.get("buildRef") ?? "").trim() || undefined,
      commitHash: String(fields.get("commitHash") ?? "").trim() || undefined,
      isBreaking: fields.get("isBreaking") === "on",
    };
    const response = await fetch("/api/changelog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(requestBody) });
    const payload = await response.json().catch(() => ({})) as { error?: string };
    if (!response.ok) throw new Error(payload.error ?? "The entry could not be published.");
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      {/* Automated Sync Card */}
      <div className="card" style={{ background: "var(--surface-1)", border: "1px solid var(--border-subtle)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "var(--space-3)" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "var(--text-base)" }}>Automated Changelog Sync</h3>
            <p className="text-muted" style={{ margin: "4px 0 0", fontSize: "var(--text-xs)" }}>
              Automatically scans recent git commits, parses Conventional Commits (feat, fix, perf, docs, sec), and publishes unrecorded updates.
            </p>
          </div>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={handleAutoSync}
            disabled={autoSyncing}
          >
            {autoSyncing ? "Scanning & Syncing…" : "Auto-Sync from Commits"}
          </button>
        </div>
        {autoSyncMsg && (
          <p style={{ margin: "var(--space-3) 0 0", color: "#4ade80", fontSize: "var(--text-xs)" }}>
            ✓ {autoSyncMsg}
          </p>
        )}
      </div>

      <form className="card" onSubmit={(event) => {
        event.preventDefault();
        if (submitting) return;
        setSubmitting(true); setError(null);
        void submitEntry(event.currentTarget).then(() => { event.currentTarget.reset(); router.refresh(); }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "The entry could not be published.")).finally(() => setSubmitting(false));
      }}>
        <h2>Manual Release Note</h2>
        <p className="text-muted">Publish custom reviewed, user-impacting changes with granular metadata.</p>
        <div className="form-row"><label>Version<input name="version" required pattern="v?[0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.-]+)?" placeholder="1.4.0" maxLength={32} /></label><label>Type<select name="type" defaultValue="FEATURE">{CHANGE_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label></div>
    <label>Title<input name="title" required maxLength={180} /></label>
    <label>Public description<textarea name="description" required rows={4} maxLength={8000} /></label>
    <label>Technical details <span className="text-muted">(optional)</span><textarea name="technicalDetails" rows={4} maxLength={20000} /></label>
    <div className="form-row"><label>Affected sections <span className="text-muted">(comma-separated)</span><input name="affectedSections" placeholder="skills, mcp, billing" maxLength={1300} /></label><label>Commit hash <span className="text-muted">(optional)</span><input name="commitHash" placeholder="7+ hexadecimal characters" maxLength={64} /></label></div>
    <div className="form-row"><label>Repair reference <span className="text-muted">(optional)</span><input name="repairRef" placeholder="REPAIR-9" maxLength={80} /></label><label>Build reference <span className="text-muted">(optional)</span><input name="buildRef" placeholder="BQ-22" maxLength={80} /></label></div>
    <label className="checkbox-label"><input type="checkbox" name="isBreaking" /> This is a breaking change</label>
    {error && <p role="alert" className="form-error">{error}</p>}
    <button className="btn btn--primary" type="submit" disabled={submitting}>{submitting ? "Publishing…" : "Publish release note"}</button>
      </form>
    </div>
  );
}
