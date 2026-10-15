"use client";

import { useState } from "react";
import { WarningCircle, ArrowsClockwise } from "@phosphor-icons/react";
import { ChangelogEntryForm } from "./ChangelogEntryForm";
import { ChangelogVisibilityTable } from "./ChangelogVisibilityTable";
import styles from "../Admin.module.css";

export interface ChangelogRow {
  id: string;
  version: string;
  type: string;
  title: string;
  releaseDate: Date | string;
  isBreaking: boolean;
  visibility: string;
  source: string;
}

interface ChangelogManagerProps {
  initialEntries: ChangelogRow[];
  dataAvailable: boolean;
}

export function ChangelogManager({ initialEntries, dataAvailable }: ChangelogManagerProps) {
  const [entries, setEntries] = useState<ChangelogRow[]>(initialEntries);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refreshEntries = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch("/api/changelog?limit=100", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.entries)) {
          setEntries(data.entries);
        }
      }
    } catch (err) {
      console.error("[changelog-manager] Failed to refresh entries:", err);
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <>
      <ChangelogEntryForm onSyncSuccess={refreshEntries} />

      <section className="card" style={{ marginTop: "var(--space-6)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-4)", flexWrap: "wrap", gap: "var(--space-2)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)" }}>
            <h2 className={styles.cardTitle} style={{ margin: 0 }}>All entries</h2>
            <button
              type="button"
              onClick={refreshEntries}
              disabled={isRefreshing}
              className="btn btn--ghost btn--sm"
              title="Refresh entries list"
              style={{ padding: "4px 8px", fontSize: "var(--text-xs)", display: "inline-flex", alignItems: "center", gap: 4 }}
            >
              <ArrowsClockwise size={14} style={{ animation: isRefreshing ? "spin 1s linear infinite" : undefined }} />
              {isRefreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
            {entries.filter((e) => e.visibility === "INTERNAL").length} hidden from public · {entries.length} total
          </span>
        </div>

        {!dataAvailable && entries.length === 0 ? (
          <p className={styles.emptyState} role="status">
            <WarningCircle size={16} aria-hidden="true" /> Changelog data is temporarily unavailable.
          </p>
        ) : entries.length === 0 ? (
          <p className={styles.emptyState}>No entries published yet.</p>
        ) : (
          <ChangelogVisibilityTable entries={entries} />
        )}
      </section>
    </>
  );
}
