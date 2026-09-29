"use client";

import Link from "next/link";
import { Lightbulb, X } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import styles from "./WhatsNew.module.css";

interface LatestChangelogEntry {
  id: string;
  version: string;
  title: string;
  type: string;
}

/** A non-blocking dashboard notice. It deliberately hides when the ledger is empty or unavailable. */
export function WhatsNew(): React.JSX.Element | null {
  const [entry, setEntry] = useState<LatestChangelogEntry | null>(null);
  const [visible, setVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/changelog/latest", { signal: controller.signal });
        if (!response.ok) return;
        const payload = await response.json() as { entry?: LatestChangelogEntry | null };
        if (!payload.entry || localStorage.getItem("SkillOS Labs Inc-changelog-seen") === payload.entry.id) return;
        setEntry(payload.entry);
        setVisible(true);
      } catch {
        // Changelog availability must never prevent dashboard use.
      } finally {
        setIsLoading(false);
      }
    })();
    return () => controller.abort();
  }, []);

  function dismiss(): void {
    if (!entry) return;
    try {
      localStorage.setItem("SkillOS Labs Inc-changelog-seen", entry.id);
    } catch {
      // A privacy-restricted browser may reject localStorage; still hide for this visit.
    }
    setVisible(false);
  }

  if (!visible || !entry) return null;
  return (
    <aside className={styles.banner} role="status" aria-live="polite" aria-label={`What's new in version ${entry.version}`}>
      <Lightbulb size={19} weight="duotone" aria-hidden="true" />
      <p><strong>v{entry.version}:</strong> {entry.title}</p>
      <Link href="/changelog" onClick={dismiss}>See all changes</Link>
      <button type="button" onClick={dismiss} aria-label="Dismiss changelog notification"><X size={16} aria-hidden="true" /></button>
    </aside>
  );
}
