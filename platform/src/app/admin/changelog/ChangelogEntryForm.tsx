"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const CHANGE_TYPES = ["FEATURE", "FIX", "SECURITY", "BREAKING", "IMPROVEMENT", "GOVERNANCE", "DOCS"] as const;

interface ChangelogEntryFormProps {
  onSyncSuccess?: () => void | Promise<void>;
}

/** Admin-only release-note authoring with server-side validation as the source of truth. */
export function ChangelogEntryForm({ onSyncSuccess }: ChangelogEntryFormProps = {}): React.JSX.Element {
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
        // Scan 50 commits to catch all recent changes including ones past the 20-commit default
        body: JSON.stringify({ maxCommits: 50 }),
      });
      const data = await res.json() as {
        newEntriesCount?: number;
        skippedCount?: number;
        hiddenCount?: number;
        totalFound?: number;
        error?: string;
        friendlyMessage?: string;
      };
      if (!res.ok) throw new Error(data.error || "Auto-sync failed.");
      
      // Immediately notify parent to refresh entries list
      if (onSyncSuccess) {
        await onSyncSuccess();
      }

      // Friendly message means git is unavailable in this environment (e.g. Vercel serverless)
      if (data.friendlyMessage && (data.newEntriesCount ?? 0) === 0) {
        setAutoSyncMsg(data.friendlyMessage);
      } else {
        const newCount = data.newEntriesCount ?? 0;
        const skipped = data.skippedCount ?? 0;
        const hidden = data.hiddenCount ?? 0;
        const publicNew = newCount - hidden;
        const total = data.totalFound ?? (newCount + skipped);

        let msg = "";
        if (newCount === 0 && skipped > 0) {
          msg = `All ${total} scanned commits are already recorded in the changelog. No new entries to add.`;
        } else if (newCount === 0) {
          msg = "No parseable Conventional Commits found in the last scanned range.";
        } else {
          const parts: string[] = [];
          if (publicNew > 0) parts.push(`${publicNew} public`);
          if (hidden > 0) parts.push(`${hidden} internal (security/governance — review below to promote)`);
          msg = `Auto-sync complete: ${newCount} new ${newCount === 1 ? "entry" : "entries"} added (${parts.join(", ")}).${
            skipped > 0 ? ` ${skipped} already recorded.` : ""
          }`;
          router.refresh();
        }
        setAutoSyncMsg(msg);
      }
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
      visibility: fields.get("visibility") ?? "PUBLIC",
    };
    const response = await fetch("/api/changelog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(requestBody) });
    const payload = await response.json().catch(() => ({})) as { error?: string };
    if (!response.ok) throw new Error(payload.error ?? "The entry could not be published.");
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      {/* Automated Sync Card */}
      <div className="card" style={{ background: "var(--bg-surface)", border: "1px solid var(--border-default)", boxShadow: "var(--shadow-sm)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "var(--space-3)" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "var(--text-base)", fontWeight: 700, color: "var(--text-primary)" }}>Automated Changelog Sync</h3>
            <p style={{ margin: "4px 0 0", fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
              Scans the last 50 git commits for Conventional Commit format (feat, fix, perf, docs, sec, governance).
              Already-recorded commits are skipped. Security and governance entries are saved as INTERNAL until promoted.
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
          <p style={{
            margin: "var(--space-3) 0 0",
            color: autoSyncMsg.startsWith("All ") ? "var(--text-secondary)" : "#22c55e",
            fontSize: "var(--text-xs)",
            fontWeight: 600,
          }}>
            {autoSyncMsg.startsWith("All ") ? "ℹ️" : "✓"} {autoSyncMsg}
          </p>
        )}
      </div>

      <form
        className="card"
        style={{ background: "var(--bg-surface)", border: "1px solid var(--border-default)", boxShadow: "var(--shadow-sm)" }}
        onSubmit={(event) => {
          event.preventDefault();
          if (submitting) return;
          setSubmitting(true);
          setError(null);
          void submitEntry(event.currentTarget)
            .then(() => {
              event.currentTarget.reset();
              router.refresh();
            })
            .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "The entry could not be published."))
            .finally(() => setSubmitting(false));
        }}
      >
        <h2 style={{ fontSize: "var(--text-xl)", fontWeight: 700, margin: "0 0 var(--space-1)", color: "var(--text-primary)" }}>Manual Release Note</h2>
        <p style={{ color: "var(--text-secondary)", fontSize: "var(--text-sm)", margin: "0 0 var(--space-6)" }}>
          Publish custom reviewed, user-impacting changes with granular metadata.
        </p>

        <div className="form-row">
          <label>
            <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Version *</span>
            <input
              name="version"
              required
              pattern="v?[0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.-]+)?"
              placeholder="e.g. 1.4.0"
              maxLength={32}
              className="input"
            />
          </label>
          <label>
            <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Change Type *</span>
            <select name="type" defaultValue="FEATURE" className="input">
              {CHANGE_TYPES.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </label>
        </div>

        <label>
          <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Title *</span>
          <input
            name="title"
            required
            maxLength={180}
            placeholder="Brief summary of what changed..."
            className="input"
          />
        </label>

        <label>
          <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Public Description *</span>
          <textarea
            name="description"
            required
            rows={4}
            maxLength={8000}
            placeholder="User-facing release notes detailing improvements, fixes, or new features..."
            className="input"
            style={{ height: "auto" }}
          />
        </label>

        <label>
          <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Technical Details <span style={{ color: "var(--text-secondary)", fontWeight: 400 }}>(optional)</span>
          </span>
          <textarea
            name="technicalDetails"
            rows={4}
            maxLength={20000}
            placeholder="Internal architectural notes, affected models, or migration notes..."
            className="input"
            style={{ height: "auto" }}
          />
        </label>

        <div className="form-row">
          <label>
            <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Affected Sections <span style={{ color: "var(--text-secondary)", fontWeight: 400 }}>(comma-separated)</span>
            </span>
            <input
              name="affectedSections"
              placeholder="skills, mcp, billing"
              maxLength={1300}
              className="input"
            />
          </label>
          <label>
            <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Commit Hash <span style={{ color: "var(--text-secondary)", fontWeight: 400 }}>(optional)</span>
            </span>
            <input
              name="commitHash"
              placeholder="7+ hexadecimal characters"
              maxLength={64}
              className="input"
            />
          </label>
        </div>

        <div className="form-row">
          <label>
            <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Repair Reference <span style={{ color: "var(--text-secondary)", fontWeight: 400 }}>(optional)</span>
            </span>
            <input
              name="repairRef"
              placeholder="e.g. REPAIR-9"
              maxLength={80}
              className="input"
            />
          </label>
          <label>
            <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Build Reference <span style={{ color: "var(--text-secondary)", fontWeight: 400 }}>(optional)</span>
            </span>
            <input
              name="buildRef"
              placeholder="e.g. BQ-22"
              maxLength={80}
              className="input"
            />
          </label>
        </div>

        <label className="checkbox-label" style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", margin: "var(--space-2) 0 var(--space-2)" }}>
          <input type="checkbox" name="isBreaking" />
          <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "var(--text-sm)" }}>This is a breaking change</span>
        </label>

        <label>
          <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "var(--text-xs)", textTransform: "uppercase", letterSpacing: "0.04em" }}>Visibility</span>
          <select name="visibility" defaultValue="PUBLIC" className="input">
            <option value="PUBLIC">Public — visible on the public changelog page</option>
            <option value="INTERNAL">Internal — admin console only, hidden from public</option>
          </select>
          <span style={{ display: "block", marginTop: 4, fontSize: "var(--text-xs)", color: "var(--text-tertiary)" }}>
            Security and governance changes are usually INTERNAL until you review and promote them.
          </span>
        </label>

        {error && <p role="alert" className="form-error" style={{ color: "var(--error)", fontSize: "var(--text-sm)", margin: "0 0 var(--space-4)" }}>{error}</p>}

        <div>
          <button className="btn btn--primary" type="submit" disabled={submitting}>
            {submitting ? "Publishing…" : "Publish release note"}
          </button>
        </div>
      </form>
    </div>
  );
}
