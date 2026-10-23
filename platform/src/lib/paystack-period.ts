import type { PaystackInterval } from "@/lib/paystack";

/** Add a billing interval in UTC while clamping at the destination month end. */
export function addPaystackBillingInterval(start: Date, interval: PaystackInterval): Date {
  const monthOffset = interval === "annual" ? 12 : 1;
  const targetMonthIndex = start.getUTCMonth() + monthOffset;
  const targetYear = start.getUTCFullYear() + Math.floor(targetMonthIndex / 12);
  const targetMonth = targetMonthIndex % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(start.getUTCDate(), lastDayOfTargetMonth);
  const end = new Date(start);
  end.setUTCFullYear(targetYear, targetMonth, targetDay);
  return end;
}
