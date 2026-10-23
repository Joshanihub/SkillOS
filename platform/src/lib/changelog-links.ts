/** Builds a stable public route for one published changelog entry. */
export function getChangelogEntryHref(entryId: string): string {
  return `/changelog/${encodeURIComponent(entryId)}`;
}
