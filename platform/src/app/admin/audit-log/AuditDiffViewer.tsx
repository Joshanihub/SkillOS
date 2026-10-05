"use client";

import { useState } from "react";
import {
  CaretDown,
  CaretRight,
  Check,
  Copy,
  ArrowsLeftRight,
} from "@phosphor-icons/react";
import styles from "./AuditLog.module.css";

interface AuditDiffViewerProps {
  id: string;
  before: string | null;
  after: string | null;
}

interface DiffRow {
  key: string;
  status: "added" | "removed" | "modified" | "unchanged";
  beforeVal: unknown;
  afterVal: unknown;
}

function parseJsonSafe(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return null;
  }
}

function computeDiff(
  beforeObj: Record<string, unknown> | null,
  afterObj: Record<string, unknown> | null
): DiffRow[] {
  const allKeys = Array.from(
    new Set([...Object.keys(beforeObj ?? {}), ...Object.keys(afterObj ?? {})])
  ).sort();

  return allKeys.map((key) => {
    const hasBefore = beforeObj !== null && key in beforeObj;
    const hasAfter = afterObj !== null && key in afterObj;
    const beforeVal = hasBefore ? beforeObj[key] : undefined;
    const afterVal = hasAfter ? afterObj[key] : undefined;

    if (!hasBefore && hasAfter) {
      return { key, status: "added", beforeVal: undefined, afterVal };
    }
    if (hasBefore && !hasAfter) {
      return { key, status: "removed", beforeVal, afterVal: undefined };
    }
    if (JSON.stringify(beforeVal) !== JSON.stringify(afterVal)) {
      return { key, status: "modified", beforeVal, afterVal };
    }
    return { key, status: "unchanged", beforeVal, afterVal };
  });
}

function formatValue(v: unknown): string {
  if (v === undefined) return "—";
  if (v === null) return "null";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export function AuditDiffViewer({ id, before, after }: AuditDiffViewerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const hasContent = Boolean(before || after);

  if (!hasContent) {
    return <span className={styles.noDiff}>No state payload</span>;
  }

  const beforeObj = parseJsonSafe(before);
  const afterObj = parseJsonSafe(after);
  const canStructuredDiff = beforeObj !== null || afterObj !== null;
  const diffRows = canStructuredDiff ? computeDiff(beforeObj, afterObj) : [];

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const payload = JSON.stringify({ before: beforeObj ?? before, after: afterObj ?? after }, null, 2);
    await navigator.clipboard.writeText(payload);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={styles.diffContainer}>
      <button
        type="button"
        className={styles.diffToggleBtn}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-controls={`diff-${id}`}
      >
        {isOpen ? <CaretDown size={14} weight="bold" /> : <CaretRight size={14} weight="bold" />}
        <span>Inspect Snapshot</span>
        <ArrowsLeftRight size={12} className={styles.diffIcon} />
      </button>

      {isOpen && (
        <div id={`diff-${id}`} className={styles.diffPanel}>
          <div className={styles.diffPanelHeader}>
            <span className={styles.diffPanelTitle}>State Transition Details</span>
            <button
              type="button"
              className={styles.copyBtn}
              onClick={handleCopy}
              title="Copy payload JSON"
            >
              {copied ? (
                <>
                  <Check size={12} weight="bold" color="#22c55e" /> Copied
                </>
              ) : (
                <>
                  <Copy size={12} /> Copy JSON
                </>
              )}
            </button>
          </div>

          {canStructuredDiff && diffRows.length > 0 ? (
            <div className={styles.diffTableWrapper}>
              <table className={styles.diffTable}>
                <thead>
                  <tr>
                    <th scope="col">Field</th>
                    <th scope="col">Status</th>
                    <th scope="col">Previous State</th>
                    <th scope="col">New State</th>
                  </tr>
                </thead>
                <tbody>
                  {diffRows.map(({ key, status, beforeVal, afterVal }) => (
                    <tr key={key} className={styles[`diffRow_${status}`]}>
                      <td className={styles.diffField}>
                        <code>{key}</code>
                      </td>
                      <td>
                        <span className={`${styles.diffTag} ${styles[`tag_${status}`]}`}>
                          {status}
                        </span>
                      </td>
                      <td className={styles.diffValBefore}>
                        <code>{formatValue(beforeVal)}</code>
                      </td>
                      <td className={styles.diffValAfter}>
                        <code>{formatValue(afterVal)}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className={styles.rawJsonGrid}>
              <div className={styles.rawBox}>
                <div className={styles.rawLabel}>Before</div>
                <pre><code>{before ?? "null"}</code></pre>
              </div>
              <div className={styles.rawBox}>
                <div className={styles.rawLabel}>After</div>
                <pre><code>{after ?? "null"}</code></pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

