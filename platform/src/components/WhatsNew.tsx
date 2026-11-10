"use client";

import Link from "next/link";
import { Lightbulb, X } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { hasConsentCategory } from "@/lib/consent";
import {
  getLatestChangelogQueryPolicy,
  LATEST_CHANGELOG_QUERY_KEY,
  type LatestChangelogResponse,
} from "@/lib/changelog-query-policy";
import styles from "./WhatsNew.module.css";

/** A non-blocking dashboard notice. It deliberately hides when the ledger is empty or unavailable. */
export function WhatsNew(): React.JSX.Element | null {
  const [visible, setVisible] = useState(false);
  const { data } = useQuery({
    ...getLatestChangelogQueryPolicy(),
    queryKey: LATEST_CHANGELOG_QUERY_KEY,
    queryFn: async (): Promise<LatestChangelogResponse> => {
      const response = await fetch("/api/changelog/latest");
      if (!response.ok) throw new Error("Latest changelog request failed.");
      return await response.json() as LatestChangelogResponse;
    },
  });
  const entry = data?.entry ?? null;

  useEffect(() => {
    if (!entry) {
      setVisible(false);
      return;
    }
    try {
      const seen = hasConsentCategory("preferences")
        ? localStorage.getItem("skillos-changelog-seen")
        : null;
      setVisible(seen !== entry.id);
    } catch {
      // A privacy-restricted browser may reject localStorage; still show the notice.
      setVisible(true);
    }
  }, [entry]);

  function dismiss(): void {
    if (!entry) return;
    if (hasConsentCategory("preferences")) {
      try {
        localStorage.setItem("skillos-changelog-seen", entry.id);
      } catch {
        // A privacy-restricted browser may reject localStorage; still hide for this visit.
      }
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
