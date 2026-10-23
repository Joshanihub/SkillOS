export const PUBLIC_COMMUNITY_AGGREGATE_THRESHOLD = 5;

/** Suppresses small public aggregates so a single person's activity is not exposed. */
export function toPublicCommunityAggregate(count: number): number | null {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError("Community aggregate count must be a non-negative safe integer.");
  }

  return count >= PUBLIC_COMMUNITY_AGGREGATE_THRESHOLD ? count : null;
}
