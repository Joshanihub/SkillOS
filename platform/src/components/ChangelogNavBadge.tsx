"use client";

import { useEffect, useState } from "react";

interface ChangelogNavBadgeProps {
  section: string;
  daysThreshold?: number;
}

/** Indicates a recent operator-authored update for one navigation section. */
export function ChangelogNavBadge({ section, daysThreshold = 7 }: ChangelogNavBadgeProps): React.JSX.Element | null {
  const [hasNew, setHasNew] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/changelog?section=${encodeURIComponent(section)}&limit=1`, { signal: controller.signal });
        if (!response.ok) return;
        const payload = await response.json() as { entries?: Array<{ releaseDate: string }> };
        const latest = payload.entries?.[0];
        if (!latest) return;
        setHasNew(new Date(latest.releaseDate).getTime() > Date.now() - daysThreshold * 86_400_000);
      } catch {
        // This indicator is supplementary and must fail closed.
      } finally {
        setIsLoading(false);
      }
    })();
    return () => controller.abort();
  }, [section, daysThreshold]);

  return hasNew ? <span aria-label={`New updates in ${section}`} role="status" style={{ fontSize: 10, fontWeight: 700, color: "var(--accent)" }}>New</span> : null;
}
