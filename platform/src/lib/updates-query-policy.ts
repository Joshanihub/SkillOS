const MIN_UPDATES_POLL_INTERVAL_MS = 30_000;
export const DEFAULT_UPDATES_POLL_INTERVAL_MS = 5 * 60_000;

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
