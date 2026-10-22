const MIN_UPDATES_POLL_INTERVAL_MS = 30_000;
export const DEFAULT_UPDATES_POLL_INTERVAL_MS = 5 * 60_000;

const MARKETPLACE_READ_SECTIONS = ["marketplace", "skills", "connectors", "workflows"] as const;

/** Maps marketplace sub-navigation names to the section key used for read state. */
export function getSectionViewKey(section: string): string {
  if (section.startsWith("marketplace-")) {
    return section.slice("marketplace-".length);
  }
  return section;
}

/** Returns the event-feed sections represented by a navigation section. */
export function getUpdateEventSections(section: string): string[] {
  if (section === "marketplace") return [...MARKETPLACE_READ_SECTIONS];
  return [getSectionViewKey(section)];
}

/** De-duplicates one source item published into several section feeds. */
export function deduplicateUpdateEvents<T extends {
  id: string;
  itemType?: string | null;
  itemRef?: string | null;
  readAt?: Date | null;
}>(events: readonly T[]): T[] {
  const uniqueEvents = new Map<string, T>();
  for (const event of events) {
    const key = event.itemRef !== null && event.itemRef !== undefined
      ? `${event.itemType ?? ""}:${event.itemRef}`
      : `event:${event.id}`;
    const previous = uniqueEvents.get(key);
    if (!previous || (previous.readAt !== undefined && previous.readAt !== null && event.readAt === null)) {
      uniqueEvents.set(key, event);
    }
  }
  return [...uniqueEvents.values()];
}

/** Sections whose badges contribute to the Marketplace navigation count. */
export function getSectionsToMarkRead(section: string): string[] {
  if (section === "marketplace") return [...MARKETPLACE_READ_SECTIONS];
  return [getSectionViewKey(section)];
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
