/**
 * Schedules for recurring bills, subscriptions and income. Pure date maths: no database.
 */
import type { Frequency } from "@/db/schema/ledger";
import { addDays, addMonths, formatWeekday, type IsoDate } from "@/lib/dates";
import type { Format } from "@/lib/format";

export const frequencies: Record<Frequency, { label: string; adjective: string; perYear: number; days?: number; months?: number }> = {
  weekly: { label: "Every week", adjective: "Weekly", perYear: 52, days: 7 },
  biweekly: { label: "Every 2 weeks", adjective: "Every 2 weeks", perYear: 26, days: 14 },
  monthly: { label: "Every month", adjective: "Monthly", perYear: 12, months: 1 },
  quarterly: { label: "Every 3 months", adjective: "Quarterly", perYear: 4, months: 3 },
  half_yearly: { label: "Every 6 months", adjective: "Every 6 months", perYear: 2, months: 6 },
  yearly: { label: "Every year", adjective: "Yearly", perYear: 1, months: 12 },
};

export const frequencyOptions = (Object.keys(frequencies) as Frequency[]).map((value) => ({
  value,
  label: frequencies[value].label,
}));

export type Schedule = { frequency: Frequency; nextDate: IsoDate; anchorDay: number; endDate: IsoDate | null };

/** The occurrence after `date`. Month-based schedules keep their day (the 31st stays the 31st). */
export function nextOccurrence(date: IsoDate, frequency: Frequency, anchorDay: number): IsoDate {
  const { days, months } = frequencies[frequency];
  return days ? addDays(date, days) : addMonths(date, months!, anchorDay);
}

/** Occurrences from the next one up to and including `until`, at most `limit`. */
export function occurrences(schedule: Schedule, until: IsoDate, limit = 12): IsoDate[] {
  const dates: IsoDate[] = [];
  let date = schedule.nextDate;
  while (date <= until && (!schedule.endDate || date <= schedule.endDate) && dates.length < limit) {
    dates.push(date);
    date = nextOccurrence(date, schedule.frequency, schedule.anchorDay);
  }
  return dates;
}

/** True once the next occurrence would fall after the end date. */
export function hasEnded(schedule: Pick<Schedule, "nextDate" | "endDate">) {
  return Boolean(schedule.endDate && schedule.nextDate > schedule.endDate);
}

/** The amount spread over a month (or a year), for comparing schedules. */
export function perMonth(units: bigint, frequency: Frequency) {
  return (units * BigInt(frequencies[frequency].perYear)) / 12n;
}

export function perYear(units: bigint, frequency: Frequency) {
  return units * BigInt(frequencies[frequency].perYear);
}

function ordinal(day: number) {
  const suffix = day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th";
  return `${day}${suffix}`;
}

/** "Monthly on the 1st", "Every 2 weeks on Friday", "Yearly on Mar 5". */
export function scheduleLabel(schedule: Pick<Schedule, "frequency" | "nextDate" | "anchorDay">, format: Format) {
  const { adjective, days, months } = frequencies[schedule.frequency];
  if (days) return `${adjective} on ${formatWeekday(schedule.nextDate)}`;
  if (months === 12) return `${adjective} on ${format.shortDate(schedule.nextDate)}`;
  return `${adjective} on the ${schedule.anchorDay === 31 ? "last day" : ordinal(schedule.anchorDay)}`;
}

/** Where an upcoming item links to: its recurring schedule, or the transaction that created the bill. */
export function upcomingHref(item: { recurring?: { row: { id: string } }; document?: { entryId?: string | null } }) {
  if (item.recurring) return `/recurring/${item.recurring.row.id}`;
  return item.document?.entryId ? `/transactions/${item.document.entryId}` : "/upcoming?view=bills";
}
