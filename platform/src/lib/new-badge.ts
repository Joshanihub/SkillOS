import 'server-only';
import { type Prisma, type PrismaClient } from '@prisma/client';

/**
 * Returns the count of new items in a section for a user.
 * An item is "new" if its createdAt is after the user's lastViewedAt for that section.
 * 
 * @param userId - The user ID
 * @param section - Section name (e.g., "marketplace", "skills", "connectors")
 * @param itemDates - Array of item creation dates to check
 * @returns Count of items newer than the user's last view of this section
 */
export async function getNewItemsCount(
  userId: string,
  section: string,
  itemDates: Date[],
  prisma: PrismaClient
): Promise<number> {
  const sectionView = await prisma.userSectionView.findUnique({
    where: {
      userId_section: {
        userId,
        section,
      },
    },
  });

  if (!sectionView) {
    // User has never viewed this section — all items are new
    return itemDates.length;
  }

  const lastViewedAt = sectionView.lastViewedAt;
  return itemDates.filter((date) => date > lastViewedAt).length;
}

/**
 * Marks a section as viewed by the user at the current timestamp.
 * Upserts the UserSectionView record.
 * 
 * @param userId - The user ID
 * @param section - Section name
 * @param prisma - Prisma client instance
 */
export async function markSectionViewed(
  userId: string,
  section: string,
  prisma: Pick<Prisma.TransactionClient, 'userSectionView'>
): Promise<void> {
  await prisma.userSectionView.upsert({
    where: {
      userId_section: {
        userId,
        section,
      },
    },
    update: {
      lastViewedAt: new Date(),
    },
    create: {
      userId,
      section,
      lastViewedAt: new Date(),
    },
  });
}

/**
 * Pure helper function to check if an item is new relative to a view timestamp.
 * 
 * @param lastViewedAt - When the user last viewed the section (null if never)
 * @param itemCreatedAt - When the item was created
 * @returns true if the item is newer than the last view
 */
export function isItemNew(
  lastViewedAt: Date | null,
  itemCreatedAt: Date
): boolean {
  if (!lastViewedAt) {
    return true; // Never viewed — everything is new
  }
  return itemCreatedAt > lastViewedAt;
}

/**
 * Gets the user's last viewed timestamp for a section.
 * Returns null if the user has never viewed the section.
 * 
 * @param userId - The user ID
 * @param section - Section name
 * @param prisma - Prisma client instance
 * @returns The last viewed timestamp or null
 */
export async function getLastViewedAt(
  userId: string,
  section: string,
  prisma: PrismaClient
): Promise<Date | null> {
  const sectionView = await prisma.userSectionView.findUnique({
    where: {
      userId_section: {
        userId,
        section,
      },
    },
  });

  return sectionView?.lastViewedAt ?? null;
}
