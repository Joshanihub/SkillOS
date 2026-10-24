/** Daily activation quota warning policy shared by previews and reservations. */
export function getQuotaWarningThreshold(dailyQuota: number): number | null {
  if (dailyQuota === -1) return null;
  if (!Number.isSafeInteger(dailyQuota) || dailyQuota < 0) {
    throw new RangeError("Daily quota must be -1 (unlimited) or a non-negative safe integer.");
  }
  if (dailyQuota === 0) return 0;
  return Math.max(1, Math.ceil(dailyQuota * 0.8));
}

/** True once, when a successful reservation crosses the warning threshold. */
export function crossesQuotaWarningThreshold(previousCount: number, dailyQuota: number): boolean {
  if (!Number.isSafeInteger(previousCount) || previousCount < 0) {
    throw new RangeError("Previous usage count must be a non-negative safe integer.");
  }
  const threshold = getQuotaWarningThreshold(dailyQuota);
  return threshold !== null && threshold > 0 && previousCount < threshold && previousCount + 1 >= threshold;
}
