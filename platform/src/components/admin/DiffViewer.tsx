"use client";

import React, { useMemo, useState } from "react";
import { GitDiff, Plus, Minus } from "@phosphor-icons/react";
import { generateSdsDiff, SdsDiffResult } from "@/lib/diff-viewer";
import styles from "./DiffViewer.module.css";

export interface DiffViewerProps {
  before?: string | null;
  after?: string | null;
  precomputedDiff?: SdsDiffResult;
  className?: string;
}

/**
 * DiffViewer — Admin Contribution Visual Diff Inspector (BUILD-FF)
 *
 * Provides side-by-side or unified line-by-line inspection of proposed skill changes.
 * Automatically classifies affected SDS components and highlights line additions/deletions.
 */
export function DiffViewer({
  before = "",
  after = "",
  precomputedDiff,
  className = "",
}: DiffViewerProps) {
  const [filterMode, setFilterMode] = useState<"all" | "changes_only">("all");

  const diffResult: SdsDiffResult = useMemo(() => {
    if (precomputedDiff) return precomputedDiff;
    return generateSdsDiff(before || "", after || "");
  }, [before, after, precomputedDiff]);

  const displayedLines = useMemo(() => {
    if (filterMode === "changes_only") {
      return diffResult.diffLines.filter((l) => l.type !== "unchanged");
    }
    return diffResult.diffLines;
  }, [diffResult.diffLines, filterMode]);

  return (
    <div className={`${styles.diffContainer} ${className}`}>
      <div className={styles.diffHeader}>
        <div className={styles.diffStats}>
          <GitDiff size={18} weight="bold" aria-hidden />
          <span className={styles.statAdded}>
            <Plus size={14} weight="bold" /> {diffResult.addedLinesCount} additions
          </span>
          <span className={styles.statRemoved}>
            <Minus size={14} weight="bold" /> {diffResult.removedLinesCount} deletions
          </span>
        </div>

        <div className={styles.filterToggle}>
          <button
            type="button"
            className={`${styles.toggleBtn} ${filterMode === "all" ? styles.toggleBtnActive : ""}`}
            onClick={() => setFilterMode("all")}
          >
            All Lines ({diffResult.diffLines.length})
          </button>
          <button
            type="button"
            className={`${styles.toggleBtn} ${filterMode === "changes_only" ? styles.toggleBtnActive : ""}`}
            onClick={() => setFilterMode("changes_only")}
          >
            Changes Only ({diffResult.addedLinesCount + diffResult.removedLinesCount})
          </button>
        </div>
      </div>

      {diffResult.changedComponents.length > 0 && (
        <div className={styles.componentsSection}>
          <h5 className={styles.componentsTitle}>
            SDS Component Impact ({diffResult.changedComponents.length})
          </h5>
          <div className={styles.componentBadges}>
            {diffResult.changedComponents.map((componentName) => {
              const change = diffResult.componentChanges[componentName];
              const badgeClass =
                change?.status === "added"
                  ? styles.badgeAdded
                  : change?.status === "removed"
                  ? styles.badgeRemoved
                  : styles.badgeModified;

              return (
                <span key={componentName} className={`${styles.componentBadge} ${badgeClass}`}>
                  {componentName} ({change?.status ?? "modified"})
                </span>
              );
            })}
          </div>
        </div>
      )}

      <div className={styles.diffScroll} role="region" aria-label="Line-by-line diff view">
        {displayedLines.length === 0 ? (
          <div style={{ padding: "1rem", color: "var(--text-muted)", textAlign: "center" }}>
            No line changes to display.
          </div>
        ) : (
          displayedLines.map((line, idx) => {
            const lineClass =
              line.type === "added"
                ? styles.lineAdded
                : line.type === "removed"
                ? styles.lineRemoved
                : styles.lineUnchanged;

            const marker = line.type === "added" ? "+" : line.type === "removed" ? "-" : " ";
            const lineNumber = line.newLineNumber ?? line.oldLineNumber ?? idx + 1;

            return (
              <div key={idx} className={`${styles.diffLine} ${lineClass}`}>
                <span className={styles.lineNumber}>{lineNumber}</span>
                <span className={styles.marker}>{marker}</span>
                <span className={styles.lineContent}>{line.content || " "}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
