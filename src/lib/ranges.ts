import { addDays, addMonths, daysBetween, formatShortMonth, monthRange, type IsoDate } from "@/lib/dates";
import type { Format } from "@/lib/format";

/** Periods for "over time" views (the charts of all accounts and of one). `?range=` in the URL. */
export const ranges = {
  "1m": { label: "1M", title: "1 month" },
  "3m": { label: "3M", title: "3 months" },
  "6m": { label: "6M", title: "6 months" },
  ytd: { label: "YTD", title: "this year" },
  "1y": { label: "1Y", title: "1 year" },
  all: { label: "All", title: "all time" },
} as const;

export type RangeKey = keyof typeof ranges;

export function parseRange(value: unknown, fallback: RangeKey = "3m"): RangeKey {
  return typeof value === "string" && Object.hasOwn(ranges, value) ? (value as RangeKey) : fallback;
}

/** The ranges to choose from, each with the page it leads to. */
export const rangeOptions = (href: (range: RangeKey) => string) =>
  (Object.keys(ranges) as RangeKey[]).map((key) => ({
    value: key,
    label: key === "all" ? "All time" : key === "ytd" ? "Year to date" : ranges[key].title,
    href: href(key),
  }));

/** Says over which time an amount changed, after that amount. */
export const rangeNote = (range: RangeKey) =>
  range === "all" ? "since you started" : range === "ytd" ? "this year" : `in ${ranges[range].title}`;

/** The first day of a range ending today; `all` starts at the first transaction. */
export function rangeStart(range: RangeKey, today: IsoDate, firstDay: IsoDate | undefined): IsoDate {
  switch (range) {
    case "1m":
      return addMonths(today, -1);
    case "3m":
      return addMonths(today, -3);
    case "6m":
      return addMonths(today, -6);
    case "ytd":
      return `${today.slice(0, 4)}-01-01`;
    case "1y":
      return addMonths(today, -12);
    case "all":
      return firstDay && firstDay < today ? firstDay : addMonths(today, -1);
  }
}

/**
 * The days whose money in and out goes with a chart from `start`. The chart counts from the end of
 * its first day, so that day is left out, unless it is the account's own `firstDay`: then all of it counts.
 */
export function movementPeriod(start: IsoDate, firstDay: IsoDate | undefined) {
  const whole = start === firstDay;
  return { from: whole ? start : addDays(start, 1), whole };
}

/**
 * The days to plot from `start` to `today`: every day up to about three months, then weekly,
 * then month ends. Always includes `start` and ends on `today`.
 */
export function sampleDays(start: IsoDate, today: IsoDate): IsoDate[] {
  const span = daysBetween(start, today);
  const days: IsoDate[] = [];
  if (span <= 100) {
    for (let day = start; day <= today; day = addDays(day, 1)) days.push(day);
    return days;
  }
  if (span <= 400) {
    for (let day = start; day < today; day = addDays(day, 7)) days.push(day);
  } else {
    days.push(start);
    for (let end = monthRange(start).end; end < today; end = monthRange(addDays(end, 1)).end) {
      if (end > start) days.push(end);
    }
  }
  days.push(today);
  return days;
}

/** Evenly spread date labels for a chart over `days`: up to `most`, fewer for a narrower chart. */
export function dayTicks(days: IsoDate[], format: Format, most = 10) {
  const last = days.length - 1;
  const count = Math.min(most, days.length);
  const longRange = daysBetween(days[0], days[last]) > 400;
  return Array.from({ length: count }, (_, i) => {
    const index = count <= 1 ? 0 : Math.round((i / (count - 1)) * last);
    const day = days[index];
    return { index, label: longRange ? `${formatShortMonth(day)} ’${day.slice(2, 4)}` : format.shortDate(day) };
  });
}
