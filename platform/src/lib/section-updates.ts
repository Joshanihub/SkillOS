export interface SectionUpdate {
  id: string;
  title: string;
  description: string;
  createdAt: Date;
  link?: string;
}

/** Combines marketplace update sources into one newest-first bounded feed. */
export function mergeMarketplaceUpdates(
  sources: readonly (readonly SectionUpdate[])[],
  limit: number,
): SectionUpdate[] {
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
    throw new RangeError("Marketplace update limit must be an integer from 1 to 10.");
  }

  return sources.flat().sort((first, second) =>
    second.createdAt.getTime() - first.createdAt.getTime()
  ).slice(0, limit);
}
