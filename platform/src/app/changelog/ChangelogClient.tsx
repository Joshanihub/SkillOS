"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Clock, FileText, Gavel, Lightbulb, ShieldCheck, Warning, Wrench, ArrowRight, ArrowLeft } from "@phosphor-icons/react";
import { getChangelogEntryHref } from "@/lib/changelog-links";
import styles from "./Changelog.module.css";

export interface SerializedChangelogEntry {
  id: string;
  version: string;
  releaseDate: string;
  type: "FEATURE" | "FIX" | "SECURITY" | "BREAKING" | "IMPROVEMENT" | "GOVERNANCE" | "DOCS";
  title: string;
  description: string;
  technicalDetails?: string | null;
  affectedSections: string[];
  repairRef?: string | null;
  buildRef?: string | null;
  isBreaking: boolean;
  commitHash?: string | null;
}

const TYPE_CONFIG = {
  FEATURE: { label: "Feature", Icon: Lightbulb },
  FIX: { label: "Fix", Icon: Wrench },
  SECURITY: { label: "Security", Icon: ShieldCheck },
  BREAKING: { label: "Breaking", Icon: Warning },
  IMPROVEMENT: { label: "Improvement", Icon: Lightbulb },
  GOVERNANCE: { label: "Governance", Icon: Gavel },
  DOCS: { label: "Documentation", Icon: FileText },
} as const;

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(date);
}

interface ChangelogClientProps {
  entries: SerializedChangelogEntry[];
  currentPage: number;
  pageCount: number;
  pageSize: number;
  totalEntries: number;
}

export function ChangelogClient({ entries, currentPage, pageCount, pageSize, totalEntries }: ChangelogClientProps): React.JSX.Element {
  const [viewMode, setViewMode] = useState<"latest" | "all">("latest");

  if (entries.length === 0) {
    return (
      <div className={styles.empty}>
        <Clock size={30} weight="duotone" aria-hidden="true" />
        <p>No changelog entries have been published yet.</p>
      </div>
    );
  }

  const latestEntries = entries.slice(0, 5);
  const totalVersions = new Set(entries.map((e) => e.version)).size;
  const hasMore = entries.length > 5;
  const firstEntryNumber = totalEntries === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const lastEntryNumber = Math.min(currentPage * pageSize, totalEntries);

  const entriesByVersion = entries.reduce<Record<string, SerializedChangelogEntry[]>>((groups, entry) => {
    (groups[entry.version] ??= []).push(entry);
    return groups;
  }, {});

  const renderEntry = (entry: SerializedChangelogEntry) => {
    const typeConfig = TYPE_CONFIG[entry.type] || TYPE_CONFIG.IMPROVEMENT;
    const Icon = typeConfig.Icon;
    // Commit IDs are hidden; only non-hash domain references are shown
    const refs = [entry.repairRef, entry.buildRef].filter(Boolean);

    return (
      <li key={entry.id} id={`entry-${entry.id}`} className={styles.entry}>
        <div className={styles.entryType}>
          <Icon size={18} weight="duotone" aria-hidden="true" />
          <span>{typeConfig.label}</span>
          {entry.isBreaking && <span className={styles.breaking}>Breaking</span>}
        </div>
        <div>
          <h3>
            <Link href={getChangelogEntryHref(entry.id)} prefetch={false}>
              {entry.title}
            </Link>
          </h3>
          <p>{entry.description}</p>
          {entry.technicalDetails && (
            <details>
              <summary>Technical details</summary>
              <p>{entry.technicalDetails}</p>
            </details>
          )}
          {refs.length > 0 && (
            <p className={styles.references}>
              Reference: {refs.join(" · ")}
            </p>
          )}
          {entry.affectedSections.length > 0 && (
            <p className={styles.sections}>
              Affected: {entry.affectedSections.join(", ")}
            </p>
          )}
        </div>
      </li>
    );
  };

  return (
    <div>
      <div className={styles.controls} role="region" aria-label="Version history controls">
        <span className={styles.filterStatus}>
          {viewMode === "latest" ? (
            <>
              Showing <strong>{latestEntries.length}</strong> of {entries.length} updates on this page · {firstEntryNumber}–{lastEntryNumber} of {totalEntries} published updates
            </>
          ) : (
            <>
              Showing <strong>{entries.length}</strong> updates across <strong>{totalVersions}</strong> releases on this page · {firstEntryNumber}–{lastEntryNumber} of {totalEntries} published updates
            </>
          )}
        </span>
        {hasMore && (
          <button
            type="button"
            onClick={() => setViewMode(viewMode === "latest" ? "all" : "latest")}
            className={styles.toggleButton}
          >
            {viewMode === "latest" ? (
              <>
                View all version history ({totalVersions} releases) <ArrowRight size={14} aria-hidden="true" />
              </>
            ) : (
              <>
                <ArrowLeft size={14} aria-hidden="true" /> Show latest 5 updates only
              </>
            )}
          </button>
        )}
      </div>

      {viewMode === "latest" ? (
        <section aria-label="Latest 5 updates">
          <ol className={styles.entryList}>
            {latestEntries.map(renderEntry)}
          </ol>
        </section>
      ) : (
        Object.entries(entriesByVersion).map(([version, versionEntries]) => (
          <section key={version} className={styles.versionSection} aria-labelledby={`version-${version}`}>
            <div className={styles.versionHeader}>
              <h2 id={`version-${version}`}>v{version}</h2>
              <time dateTime={versionEntries[0].releaseDate}>{formatDate(versionEntries[0].releaseDate)}</time>
            </div>
            <ol className={styles.entryList}>
              {versionEntries.map(renderEntry)}
            </ol>
          </section>
        ))
      )}

      {pageCount > 1 && (
        <nav className={styles.pagination} aria-label="Changelog pages">
          {currentPage > 1 ? (
            <Link href={`/changelog?page=${currentPage - 1}`} rel="prev">← Previous page</Link>
          ) : <span aria-disabled="true">← Previous page</span>}
          <span aria-current="page">Page {currentPage} of {pageCount}</span>
          {currentPage < pageCount ? (
            <Link href={`/changelog?page=${currentPage + 1}`} rel="next">Next page →</Link>
          ) : <span aria-disabled="true">Next page →</span>}
        </nav>
      )}
    </div>
  );
}
