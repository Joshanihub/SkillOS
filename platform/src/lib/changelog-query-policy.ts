export const LATEST_CHANGELOG_STALE_TIME_MS = 5 * 60_000;
export const PUBLIC_CHANGELOG_PAGE_SIZE = 50;

export const LATEST_CHANGELOG_QUERY_KEY = ["public", "changelog", "latest"] as const;

export interface LatestChangelogEntry {
  id: string;
  version: string;
  title: string;
  type: string;
}

export interface LatestChangelogResponse {
  entry: LatestChangelogEntry | null;
}

export function getLatestChangelogQueryPolicy() {
  return {
    staleTime: LATEST_CHANGELOG_STALE_TIME_MS,
    refetchOnWindowFocus: false as const,
    refetchOnReconnect: false as const,
    retry: false as const,
  };
}
