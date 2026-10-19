const MIN_UPDATES_POLL_INTERVAL_MS = 30_000;
export const DEFAULT_UPDATES_POLL_INTERVAL_MS = 5 * 60_000;

const MARKETPLACE_READ_SECTIONS = ["marketplace", "skills", "connectors", "workflows"] as const;

/** The aggregate marketplace count is the sum of these per-section counters. */
export function getSectionsToMarkRead(section: string): string[] {
  if (section === "marketplace") return [...MARKETPLACE_READ_SECTIONS];
  if (section.startsWith("marketplace-")) {
    const childSection = section.slice("marketplace-".length);
    return [childSection];
  }
  return [section];
}

export function getUpdatesQueryKey(userId: string): readonly ["user", string, "new-content"] {
  return ["user", userId, "new-content"];
}

export function getSectionUpdatesQueryKey(
  userId: string,
  section: string,
  limit: number
): readonly ["user", string, "section-updates", string, number] {
  return ["user", userId, "section-updates", section, limit];
}

export function getUpdatesQueryPolicy(pollInterval: number) {
  const safePollInterval = Math.max(MIN_UPDATES_POLL_INTERVAL_MS, pollInterval);

  return {
    staleTime: safePollInterval,
    refetchInterval: safePollInterval,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    retry: false as const,
  };
}
