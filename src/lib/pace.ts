import { monthRange, type IsoDate } from "@/lib/dates";

/** How much of a month has gone by, in days: none of a month ahead, all of a past one. */
export type MonthPassed = { day: number; days: number };

export function monthPassed(month: IsoDate, today: IsoDate): MonthPassed {
  const { start, end } = monthRange(month);
  const days = Number(end.slice(8));
  return { day: today < start ? 0 : today > end ? days : Number(today.slice(8)), days };
}

/**
 * The tone of a spending budget: red past it; amber when at this pace it would end up past it,
 * once half is spent (one early shop says little). Using exactly all of it is fine.
 */
export function spendingTone(actual: bigint, budget: bigint | null, { day, days }: MonthPassed) {
  if (budget === null) return "good";
  if (actual > budget) return "over";
  const ahead = day > 0 && actual * BigInt(days) > budget * BigInt(day);
  return actual < budget && actual * 2n >= budget && ahead ? "near" : "good";
}
