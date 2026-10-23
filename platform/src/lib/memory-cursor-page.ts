export interface CursorPage<T extends { id: string }> {
  records: T[];
  nextCursor: string | null;
}

/** Turns a bounded `pageSize + 1` database result into a cursor response. */
export function getCursorPage<T extends { id: string }>(rows: readonly T[], pageSize: number): CursorPage<T> {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new RangeError("Page size must be a positive safe integer.");
  }

  const records = rows.slice(0, pageSize + 1);
  const nextCursor = records.length > pageSize ? records.pop()?.id ?? null : null;
  return { records, nextCursor };
}
