"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeSlash, GitCommit } from "@phosphor-icons/react";

interface ChangelogRow {
  id: string;
  version: string;
  type: string;
  title: string;
  releaseDate: Date | string;
  isBreaking: boolean;
  visibility: string;
  source: string;
}

interface Props {
  entries: ChangelogRow[];
}

const SOURCE_LABELS: Record<string, string> = {
  MANUAL: "Manual",
  AUTO_SYNC: "Auto-sync",
};

const TYPE_COLORS: Record<string, string> = {
  FEATURE: "color-mix(in srgb, #22c55e 20%, transparent)",
  FIX: "color-mix(in srgb, #3b82f6 20%, transparent)",
  SECURITY: "color-mix(in srgb, #f59e0b 20%, transparent)",
  BREAKING: "color-mix(in srgb, #dc2626 20%, transparent)",
  IMPROVEMENT: "color-mix(in srgb, #a78bfa 20%, transparent)",
  GOVERNANCE: "color-mix(in srgb, #6366f1 20%, transparent)",
  DOCS: "color-mix(in srgb, #64748b 20%, transparent)",
};

function formatDate(d: Date | string): string {
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function VisibilityToggle({ entry }: { entry: ChangelogRow }): React.JSX.Element {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [currentVisibility, setCurrentVisibility] = useState(entry.visibility);
  const [error, setError] = useState<string | null>(null);

  const isPublic = currentVisibility === "PUBLIC";
  const targetVisibility = isPublic ? "INTERNAL" : "PUBLIC";
  const label = isPublic ? "Hide from public" : "Promote to public";

  async function toggle(): Promise<void> {
    setError(null);
    try {
      const res = await fetch(`/api/changelog/${entry.id}/visibility`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibility: targetVisibility }),
      });
      const data = await res.json() as { error?: string; entry?: { visibility: string } };
      if (!res.ok) throw new Error(data.error ?? "Update failed.");
      setCurrentVisibility(data.entry?.visibility ?? targetVisibility);
      startTransition(() => router.refresh());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update visibility.");
    }
  }

  return (
    <span style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={isPending}
        title={label}
        aria-label={`${label}: ${entry.title}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "4px",
          padding: "4px 10px",
          borderRadius: "var(--radius-sm)",
          border: `1px solid ${isPublic ? "var(--surface-3)" : "color-mix(in srgb, #f59e0b 50%, transparent)"}`,
          background: isPublic ? "var(--surface-1)" : "color-mix(in srgb, #f59e0b 12%, transparent)",
          color: isPublic ? "var(--text-secondary)" : "#f59e0b",
          fontSize: "var(--text-xs)",
          fontWeight: 600,
          cursor: isPending ? "wait" : "pointer",
          whiteSpace: "nowrap",
          transition: "all 0.15s ease",
        }}
      >
        {isPublic
          ? <><Eye size={13} aria-hidden="true" /> Public</>
          : <><EyeSlash size={13} aria-hidden="true" /> Internal</>
        }
      </button>
      {error && (
        <span role="alert" style={{ fontSize: "10px", color: "var(--error)", maxWidth: 120 }}>
          {error}
        </span>
      )}
    </span>
  );
}

/** Admin-only table that shows all changelog entries with inline visibility controls. */
export function ChangelogVisibilityTable({ entries }: Props): React.JSX.Element {
  return (
    <div style={{ overflowX: "auto" }}>
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          fontSize: "var(--text-sm)",
          tableLayout: "fixed",
        }}
      >
        <colgroup>
          <col style={{ width: "110px" }} />
          <col style={{ width: "76px" }} />
          <col style={{ width: "100px" }} />
          <col />
          <col style={{ width: "82px" }} />
          <col style={{ width: "130px" }} />
        </colgroup>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--surface-3)" }}>
            {["Date", "Version", "Type", "Title", "Source", "Visibility"].map((h) => (
              <th
                key={h}
                scope="col"
                style={{
                  padding: "8px 10px",
                  textAlign: "left",
                  fontWeight: 700,
                  fontSize: "var(--text-xs)",
                  color: "var(--text-secondary)",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  whiteSpace: "nowrap",
                }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr
              key={entry.id}
              style={{
                borderBottom: "1px solid var(--surface-2)",
                opacity: entry.visibility === "INTERNAL" ? 0.72 : 1,
              }}
            >
              <td style={{ padding: "10px 10px", color: "var(--text-tertiary)", fontSize: "var(--text-xs)", whiteSpace: "nowrap" }}>
                {formatDate(entry.releaseDate)}
              </td>
              <td style={{ padding: "10px 10px", fontFamily: "var(--font-mono)", fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
                v{entry.version}
              </td>
              <td style={{ padding: "10px 10px" }}>
                <span
                  style={{
                    padding: "2px 7px",
                    borderRadius: "var(--radius-sm)",
                    background: TYPE_COLORS[entry.type] ?? "var(--surface-2)",
                    fontSize: "10px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    whiteSpace: "nowrap",
                  }}
                >
                  {entry.type}
                </span>
                {entry.isBreaking && (
                  <span style={{ marginLeft: 4, fontSize: "10px", fontWeight: 700, color: "#dc2626" }}>!</span>
                )}
              </td>
              <td style={{ padding: "10px 10px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {entry.title}
              </td>
              <td style={{ padding: "10px 10px" }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: "var(--text-xs)",
                    color: "var(--text-tertiary)",
                  }}
                >
                  {entry.source === "AUTO_SYNC" && <GitCommit size={12} aria-hidden="true" />}
                  {SOURCE_LABELS[entry.source] ?? entry.source}
                </span>
              </td>
              <td style={{ padding: "10px 10px" }}>
                <VisibilityToggle entry={entry} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
