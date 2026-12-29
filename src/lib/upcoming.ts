/**
 * How far ahead the Upcoming page looks, and the sections it lists things in. Pure date maths: no database.
 */
import { addDays, addMonths, formatMonth, monthRange, type IsoDate } from "@/lib/dates";

/** `?period=` in the URL. */
export const upcomingPeriods = {
  thisMonth: "This month",
  nextMonth: "Next month",
  "3m": "3 months",
  "12m": "12 months",
} as const;

export type UpcomingPeriod = keyof typeof upcomingPeriods;

const usual: UpcomingPeriod = "nextMonth";

export function parseUpcomingPeriod(value: unknown): UpcomingPeriod {
  return typeof value === "string" && Object.hasOwn(upcomingPeriods, value) ? (value as UpcomingPeriod) : usual;
}

/**
 * The last day of a period. 3 and 12 months are counted from today and stop a day short of the
 * same date, so what is due every month is in there 3 or 12 times, and what is due every year once.
 */
export function upcomingUntil(period: UpcomingPeriod, today: IsoDate): IsoDate {
  switch (period) {
    case "thisMonth":
      return monthRange(today).end;
    case "nextMonth":
      return monthRange(addMonths(today, 1, 1)).end;
    case "3m":
      return addDays(addMonths(today, 3), -1);
    case "12m":
      return addDays(addMonths(today, 12), -1);
  }
}

/** The Upcoming page with a view, a period and a status of bills; the usual ones stay out of the address. */
export function upcomingPageHref({ view, period, status }: { view?: "bills"; period: UpcomingPeriod; status?: string }) {
  const params = new URLSearchParams();
  if (view) params.set("view", view);
  if (status) params.set("status", status);
  if (period !== usual) params.set("period", period);
  const query = params.toString();
  return query ? `/upcoming?${query}` : "/upcoming";
}

/** Items (by date, undated last) in sections: overdue, the next 7 days, then by month, and undated. */
export function upcomingSections<T extends { date: IsoDate | null; dueIn: number | null }>(items: T[], today: IsoDate, until: IsoDate) {
  const monthEnd = upcomingUntil("thisMonth", today);
  const nextMonthEnd = upcomingUntil("nextMonth", today);
  // At the end of a month, "This month" stops before the 7 days are over.
  const soon = until < addDays(today, 7) ? "This month" : "Next 7 days";
  const titleOf = ({ date, dueIn }: T) => {
    if (date === null || dueIn === null) return "No due date";
    if (dueIn < 0) return "Overdue";
    if (dueIn <= 7) return soon;
    if (date <= monthEnd) return "Later this month";
    return date <= nextMonthEnd ? "Next month" : formatMonth(date);
  };
  const sections: { title: string; items: T[] }[] = [];
  for (const item of items) {
    const title = titleOf(item);
    const last = sections.at(-1);
    if (last?.title === title) last.items.push(item);
    else sections.push({ title, items: [item] });
  }
  return sections;
}
