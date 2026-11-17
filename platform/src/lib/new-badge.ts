import 'server-only';
import { type Prisma, type PrismaClient } from '@prisma/client';

// Re-export pure helpers so callers can import everything from one place.
export {
  isItemNew,
  isItemNewV2,
  maxDate,
  CATALOG_NEW_WINDOW_MS,
  getCatalogEffectiveFloor,
  countNewCatalogItems,
} from './new-badge-pure';

// ---------------------------------------------------------------------------
// DB-backed helpers (server-only)
// ---------------------------------------------------------------------------

/**
 * Returns the count of new items in a section for a user.
 * An item is "new" if its createdAt is after the user's lastViewedAt.
 * Legacy helper — use isItemNewV2 for new call-sites.
 */
export async function getNewItemsCount(
  userId: string,
  section: string,
  itemDates: Date[],
  prisma: PrismaClient
): Promise<number> {
  const sectionView = await prisma.userSectionView.findUnique({
    where: { userId_section: { userId, section } },
  });

  if (!sectionView) {
    return itemDates.length; // legacy: all items new when never visited
  }

  const lastViewedAt = sectionView.lastViewedAt;
  return itemDates.filter((date) => date > lastViewedAt).length;
}

/**
 * Marks a section as viewed by the user at the given timestamp (defaults to now).
 *
 * The cursor timestamp should be:
 *   • the max(firstPublishedAt) of items rendered on screen for ≥1 second, OR
 *   • new Date() when recording a nav visit.
 * Never call this on a prefetch / GET; only after real user dwell.
 */
export async function markSectionViewed(
  userId: string,
  section: string,
  prisma: Pick<Prisma.TransactionClient, 'userSectionView'>,
  at: Date = new Date()
): Promise<void> {
  await prisma.userSectionView.upsert({
    where: { userId_section: { userId, section } },
    update: { lastViewedAt: at },
    create: { userId, section, lastViewedAt: at },
  });
}

/**
 * Gets the user's last viewed timestamp for a section.
 * Returns null if the user has never viewed the section.
 */
export async function getLastViewedAt(
  userId: string,
  section: string,
  prisma: PrismaClient
): Promise<Date | null> {
  const sectionView = await prisma.userSectionView.findUnique({
    where: { userId_section: { userId, section } },
  });
  return sectionView?.lastViewedAt ?? null;
}
