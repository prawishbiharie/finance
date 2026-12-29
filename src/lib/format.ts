/**
 * How dates and amounts are written, which each person chooses for themselves (Settings → Display).
 * Only the writing differs: every figure is worked out and rounded the same way for everyone, and
 * amounts can always be typed with a point or a comma. Safe to import anywhere.
 *
 * - Server Components: `await getFormat()` (or `use(getFormat())`) from `server/format.ts`.
 * - Client Components: `useFormat()` from `components/format.tsx`.
 * - Messages made outside rendering, by the schemas and the service: `currentFormat()`.
 */

import { siteConfig } from "@/config/site";
import { decimalsFor } from "@/lib/chart-scale";
import { daysBetween, formatMonthDay, formatShortMonth, formatTime, formatWeekday, today, toIso, type IsoDate } from "@/lib/dates";
import { currencyDecimals, fromUnits, isCurrency, isTooLarge, parseAmount, roundMoney, stripCurrency, toInputValue, toUnits } from "@/lib/money";

/** Each with how it writes December 28, 2026. */
export const dateFormats = {
  "month-day": "Dec 28, 2026",
  "day-month": "28 Dec 2026",
  "dd-mm-yyyy": "28-12-2026",
  "mm/dd/yyyy": "12/28/2026",
  "yyyy-mm-dd": "2026-12-28",
} as const;

/** Each with its marks for thousands and decimals. The space doesn't break a line. */
export const numberFormats = {
  "comma-point": { label: "1,234.56", group: ",", decimal: "." },
  "point-comma": { label: "1.234,56", group: ".", decimal: "," },
  "space-comma": { label: "1 234,56", group: "\u00a0", decimal: "," },
} as const;

/** The first column of the calendar, as days are numbered in JavaScript. */
export const weekStarts = { 1: "Monday", 0: "Sunday", 6: "Saturday" } as const;

export type DateFormat = keyof typeof dateFormats;
export type NumberFormat = keyof typeof numberFormats;
export type WeekStart = keyof typeof weekStarts;
export type FormatSettings = { dateFormat: DateFormat; numberFormat: NumberFormat; weekStart: WeekStart };

const standard: FormatSettings = { dateFormat: "month-day", numberFormat: "comma-point", weekStart: 0 };

/** What someone chose; the standard for what they left alone. */
export function formatSettings(person?: { dateFormat?: string | null; numberFormat?: string | null; weekStart?: number | null } | null): FormatSettings {
  const chosen = <T extends object>(options: T, value: string | number | null | undefined, usual: keyof T) =>
    value != null && Object.hasOwn(options, value) ? (value as keyof T) : usual;
  return {
    dateFormat: chosen(dateFormats, person?.dateFormat, standard.dateFormat),
    numberFormat: chosen(numberFormats, person?.numberFormat, standard.numberFormat),
    weekStart: chosen(weekStarts, person?.weekStart, standard.weekStart),
  };
}

type Sign = Intl.NumberFormatOptions["signDisplay"];

function build(settings: FormatSettings) {
  const { dateFormat } = settings;
  const marks = numberFormats[settings.numberFormat];
  const dayFirst = dateFormat === "day-month" || dateFormat === "dd-mm-yyyy";
  const formatters = new Map<string, Intl.NumberFormat>();

  /** Intl writes the figure; only its marks are replaced. A decimal string stays exact. */
  function write(value: number | string, options: Intl.NumberFormatOptions = {}) {
    const key = JSON.stringify(options);
    let formatter = formatters.get(key);
    if (!formatter) formatters.set(key, (formatter = new Intl.NumberFormat(siteConfig.locale, options)));
    return formatter
      .formatToParts(value as Intl.StringNumericLiteral)
      .map(({ type, value }) => (type === "group" ? marks.group : type === "decimal" ? marks.decimal : value))
      .join("");
  }

  /** A plain decimal string ("37.5") with the decimal mark, for fields and rates as they were typed. */
  const decimal = (text: string) => text.replace(/[.,]/, marks.decimal);

  /**
   * "€1,234.50" for a decimal string or units. `sign: "always"` shows "+" too (for flows).
   * Uses the currency's own minor units (2 for EUR, 0 for JPY).
   */
  const money = (value: string | bigint, currency: string, { sign = "auto" }: { sign?: Sign } = {}) => {
    // Rounded here, not by Intl, which writes a leftover fraction below zero as "-€0.00".
    const units = roundMoney(typeof value === "bigint" ? value : toUnits(value), currency);
    return write(fromUnits(units), { style: "currency", currency, signDisplay: sign });
  };

  /** "Dec 22, 2026". */
  const date = (day: IsoDate) => {
    const [year, month, number] = day.split("-");
    switch (dateFormat) {
      case "month-day":
        return `${formatMonthDay(day)}, ${Number(year)}`;
      case "day-month":
        return `${Number(number)} ${formatShortMonth(day)} ${Number(year)}`;
      case "dd-mm-yyyy":
        return `${number}-${month}-${year}`;
      case "mm/dd/yyyy":
        return `${month}/${number}/${year}`;
      case "yyyy-mm-dd":
        return day;
    }
  };

  /** "Dec 22" or "22 Dec": always with the month's name, as two bare numbers could be either. */
  const shortDate = (day: IsoDate) => (dayFirst ? `${Number(day.slice(8))} ${formatShortMonth(day)}` : formatMonthDay(day));

  /** Why `input` is not an amount in `currency`, for the field it was typed in. */
  const amountError = (input: string, currency?: string) => {
    if (parseAmount(input, currency) !== null) return undefined;
    const typed = stripCurrency(input, currency);
    if (isTooLarge(input)) return "That amount is too large";
    if (typed && !/^-?[\d.,]*\d[\d.,]*$/.test(typed)) return `“${input.trim()}” is not a number`;
    if (!currency || !isCurrency(currency)) return `Enter an amount, like ${decimal("1234.56")}`;
    const decimals = currencyDecimals(currency);
    return decimals === 0
      ? `${currency} has no decimals: type a whole number, like 1234`
      : `${currency} has ${decimals} decimals: type 1234 or ${decimal(`1234.${"5".padEnd(decimals, "0")}`)}`;
  };

  return {
    settings,
    decimal,
    money,
    date,
    shortDate,
    amountError,
    /** An amount to put in a field: "1234.50", without thousands. */
    input: (value: string | bigint) => decimal(toInputValue(value)),
    /** What a typed amount will be saved as ("= €1,234.50"), shown under its field. */
    amountHint: (input: string | undefined, currency: string | undefined) => {
      if (!input?.trim() || !currency || !isCurrency(currency)) return undefined;
      const units = parseAmount(input, currency);
      return units === null ? amountError(input, currency) : `= ${money(units, currency)}`;
    },
    /** A count: "1,990". */
    count: (value: number) => write(value),
    /** "12.5%", or "+12.5%" with `sign`. Takes a percentage (12.5), not a ratio (0.125). */
    percent: (value: number, { sign = false, digits = 1 }: { sign?: boolean; digits?: number } = {}) =>
      write(value / 100, { style: "percent", maximumFractionDigits: digits, signDisplay: sign ? "exceptZero" : "auto" }),
    /** A rate to read: six significant digits ("39.9186", "0.0250519"). */
    rate: (rate: string | number) => write(Number(rate), { maximumSignificantDigits: 6 }),
    /**
     * Short currency labels for an axis: "€1.2K". Never rounded, or two gridlines could read the
     * same. `precise` gives four significant digits, for small figures such as exchange rates.
     */
    axis: (currency: string, ticks: number[], precise = false) => {
      const options: Intl.NumberFormatOptions = precise
        ? { style: "currency", currency, minimumSignificantDigits: 1, maximumSignificantDigits: 4 }
        : { style: "currency", currency, notation: "compact", maximumFractionDigits: Math.max(...ticks.map(decimalsFor)) };
      return (value: number) => write(value, options);
    },
    /**
     * "Dec 22", with the year whenever leaving it out could mean another one: a past date from an
     * earlier year, or one most of a year or more ahead.
     */
    nearDate: (day: IsoDate, now: IsoDate = toIso(new Date())) => {
      const clear = day < now ? day.slice(0, 4) === now.slice(0, 4) : daysBetween(now, day) < 330;
      return clear ? shortDate(day) : date(day);
    },
    /** "Monday, December 28". */
    longDay: (day: IsoDate) => (dayFirst ? `${formatWeekday(day)} ${Number(day.slice(8))} ${formatMonthDay(day, "long").split(" ")[0]}` : `${formatWeekday(day)}, ${formatMonthDay(day, "long")}`),
    /** "Dec 22, 2026, 2:05 PM" for a moment, on the clocks of a time zone. */
    dateTime: (at: Date, timeZone: string) => `${date(today(timeZone, at))}, ${formatTime(at, timeZone)}`,
  };
}

export type Format = ReturnType<typeof build>;

const built = new Map<string, Format>();

/** The formatting that goes with these settings: the same object every time. */
export function formatFor(settings: FormatSettings): Format {
  const key = `${settings.dateFormat} ${settings.numberFormat} ${settings.weekStart}`;
  let format = built.get(key);
  if (!format) built.set(key, (format = build(settings)));
  return format;
}

/** For what isn't written for anyone in particular, such as downloads. */
export const standardFormat = formatFor(standard);

let current: () => Format | undefined = () => undefined;

/** Says where `currentFormat` finds the person's: in the browser what the page set, on the server the running action's. */
export function setCurrentFormat(source: () => Format | undefined) {
  current = source;
}

/** For messages made outside rendering. Not for rendering: a server draws pages for several people at once. */
export const currentFormat = () => current() ?? standardFormat;
