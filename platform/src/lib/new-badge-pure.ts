/**
 * Pure, side-effect-free helpers for the V2 newness logic.
 * No server-only guard — safe to import in both server components, client components, and tests.
 */

/** Catalog items (skills, connectors, workflows) are shown as NEW for 14 days. */
export const CATALOG_NEW_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Returns the later of two nullable dates, or null if both are null/undefined.
 */
export function maxDate(a: Date | null | undefined, b: Date | null | undefined): Date | null {
  if (!a) return b ?? null;
  if (!b) return a ?? null;
  return a.getTime() > b.getTime() ? a : b;
}

/**
 * Single source of truth for the catalog "new since" date floor.
 *
 * Used identically by:
 *   1. Card Badges (SkillCard, MarketplaceBrowser):
 *      `showNewBadge = item.firstPublishedAt > getCatalogEffectiveFloor(...)`
 *   2. Navigation Count Queries (/api/user/new-content, getMarketplaceUpdateSnapshot):
 *      `where: { firstPublishedAt: { gt: getCatalogEffectiveFloor(...) } }`
 *
 * Rules:
 *   - 14-day recency window: An item older than (now - 14d) is never new.
 *   - Account baseline floor: Brand-new users never see items published before
 *     their signup (baselineAt) as new.
 *   - Section cursor floor: Users never see items published before their last
 *     view of this section (lastViewedAt) as new.
 *   - Anonymous visitors: only the 14-day age gate applies (lastViewedAt === undefined).
 *
 * Mathematical definition:
 *   For anonymous:     floor = (now - 14 days)
 *   For authenticated: floor = max(now - 14 days, max(baselineAt, lastViewedAt))
 */
export function getCatalogEffectiveFloor(opts: {
  lastViewedAt?: Date | null;
  baselineAt?: Date | null;
  now?: number;
}): Date {
  const now = opts.now ?? Date.now();
  // Subtract 1ms so the boundary is exclusive on the OLD side:
  // an item published at exactly (now - 14d) is still NEW.
  // "Items must be MORE THAN 14 days old to be excluded" (> 14d, not >= 14d).
  const ageGateFloor = new Date(now - CATALOG_NEW_WINDOW_MS - 1);

  // Anonymous visitor: only the 14-day window applies
  if (opts.lastViewedAt === undefined) {
    return ageGateFloor;
  }

  // Authenticated user: floor is max(14d_window, baselineAt, lastViewedAt)
  const userFloor = maxDate(opts.lastViewedAt, opts.baselineAt);
  if (!userFloor) {
    return ageGateFloor;
  }

  return userFloor.getTime() > ageGateFloor.getTime() ? userFloor : ageGateFloor;
}

/**
 * Evaluates whether an individual catalog item should display the "NEW" badge.
 * Delegates directly to getCatalogEffectiveFloor so card badges and nav counts
 * can never diverge in their evaluation logic.
 */
export function isItemNewV2(opts: {
  firstPublishedAt: Date;
  lastViewedAt: Date | null | undefined;
  baselineAt: Date | null | undefined;
  now?: number;
}): boolean {
  const floor = getCatalogEffectiveFloor({
    lastViewedAt: opts.lastViewedAt,
    baselineAt: opts.baselineAt,
    now: opts.now,
  });

  return opts.firstPublishedAt.getTime() > floor.getTime();
}

/**
 * Pure helper to count new items in any array of catalog records.
 * Uses the exact same isItemNewV2 predicate as the individual card badges.
 */
export function countNewCatalogItems(opts: {
  items: Array<{ firstPublishedAt: Date | string }>;
  lastViewedAt: Date | null | undefined;
  baselineAt: Date | null | undefined;
  now?: number;
}): number {
  return opts.items.filter((item) =>
    isItemNewV2({
      firstPublishedAt: typeof item.firstPublishedAt === 'string' ? new Date(item.firstPublishedAt) : item.firstPublishedAt,
      lastViewedAt: opts.lastViewedAt,
      baselineAt: opts.baselineAt,
      now: opts.now,
    })
  ).length;
}

/**
 * Legacy V1 pure helper — preserved for un-migrated call-sites.
 *
 * BUG: isItemNew(null, any) returns true, so anonymous visitors and
 * brand-new accounts see NEW on 100% of cards. Under V2, use isItemNewV2().
 */
export function isItemNew(
  lastViewedAt: Date | null,
  itemCreatedAt: Date
): boolean {
  if (!lastViewedAt) {
    return true; // V1 bug — intentionally left for legacy path
  }
  return itemCreatedAt > lastViewedAt;
}
