import { siteConfig } from "@/config/site";

/** Calendar dates are ISO strings ("2026-12-22"), never Date objects, so time zones cannot shift them. */
export type IsoDate = string;

/** Today in the given IANA time zone. */
export function today(timeZone: string, at = new Date()): IsoDate {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    at,
  );
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** First and last day of the month containing `date`. */
export function monthRange(date: IsoDate): { start: IsoDate; end: IsoDate } {
  const [year, month] = date.split("-").map(Number);
  return { start: iso(year, month, 1), end: iso(year, month, daysInMonth(year, month)) };
}

function parts(date: IsoDate) {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

function iso(year: number, month: number, day: number): IsoDate {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** First day of the month containing `date`. */
export function monthStart(date: IsoDate): IsoDate {
  const { year, month } = parts(date);
  return iso(year, month, 1);
}

/**
 * Moves by whole months, landing on `day` (default: the same day) or the month's last day when
 * it is shorter: Jan 31 + 1 month = Feb 28.
 */
export function addMonths(date: IsoDate, months: number, day = parts(date).day): IsoDate {
  const { year, month } = parts(date);
  const index = year * 12 + (month - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return iso(y, m, Math.min(day, daysInMonth(y, m)));
}

/** Whole months from the month of `from` to the month of `to`. */
export function monthsBetween(from: IsoDate, to: IsoDate) {
  const a = parts(from);
  const b = parts(to);
  return (b.year - a.year) * 12 + (b.month - a.month);
}

/** "2026-12" for a month URL parameter; accepts "2026-12" back via `parseMonthParam`. */
export function monthParam(date: IsoDate) {
  return date.slice(0, 7);
}

export function parseMonthParam(value: unknown): IsoDate | undefined {
  return isIsoDate(`${value}-01`) ? `${value}-01` : undefined;
}

/** Days the app works with. A year outside it is a slip ("0202"), and would stretch every chart over ages. */
const FIRST_DAY = "1900-01-01";
const LAST_DAY = "2199-12-31";

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < FIRST_DAY || value > LAST_DAY) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // February 31 parses, but as a day in March.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// How a whole date is written is up to the person: see lib/format.ts. These are the same for everyone.
const monthFormat = new Intl.DateTimeFormat(siteConfig.locale, { month: "long", year: "numeric", timeZone: "UTC" });
const shortMonthFormat = new Intl.DateTimeFormat(siteConfig.locale, { month: "short", timeZone: "UTC" });
const monthDayFormats = {
  short: new Intl.DateTimeFormat(siteConfig.locale, { month: "short", day: "numeric", timeZone: "UTC" }),
  long: new Intl.DateTimeFormat(siteConfig.locale, { month: "long", day: "numeric", timeZone: "UTC" }),
};
const weekdayFormat = new Intl.DateTimeFormat(siteConfig.locale, { weekday: "long", timeZone: "UTC" });

/** "December 2026". */
export function formatMonth(date: IsoDate) {
  return monthFormat.format(new Date(`${date}T00:00:00Z`));
}

/** "Dec". */
export function formatShortMonth(date: IsoDate) {
  return shortMonthFormat.format(new Date(`${date}T00:00:00Z`));
}

/** "Dec 22" or "December 22". */
export function formatMonthDay(date: IsoDate, month: "short" | "long" = "short") {
  return monthDayFormats[month].format(new Date(`${date}T00:00:00Z`));
}

/** "Tuesday". */
export function formatWeekday(date: IsoDate) {
  return weekdayFormat.format(new Date(`${date}T00:00:00Z`));
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: IsoDate, to: IsoDate) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "2:05 PM" for a moment, on the clocks of a time zone. */
export function formatTime(at: Date, timeZone: string) {
  return new Intl.DateTimeFormat(siteConfig.locale, { timeStyle: "short", timeZone }).format(at);
}

export function isTimeZone(zone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** An ISO date as a local `Date`, for date pickers. */
export function toDate(value: string | undefined) {
  if (!value) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}
/** The local day of a `Date` as an ISO date; empty without one. */
export function toIso(date: Date | undefined) {
  if (!date) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
