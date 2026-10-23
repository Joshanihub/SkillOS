import type { Prisma } from "@prisma/client";

export interface MemoryOwnership {
  userId: string | null;
  isSeeded: boolean;
}

/**
 * Builds the database visibility scope shared by every memory read surface.
 * Unowned records are visible globally only when they are explicitly seeded.
 */
export function getMemoryReadWhere(userId?: string | null): Prisma.MemoryRecordWhereInput {
  const globalSeedScope = { userId: null, isSeeded: true } as const;
  if (!userId) return globalSeedScope;

  return {
    OR: [
      { userId },
      globalSeedScope,
    ],
  };
}

/** Pure counterpart used by policy tests and non-Prisma consumers. */
export function canUserReadMemoryRecord(record: MemoryOwnership, userId?: string | null): boolean {
  return (Boolean(userId) && record.userId === userId) ||
    (record.userId === null && record.isSeeded === true);
}
