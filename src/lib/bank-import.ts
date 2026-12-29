import { isIsoDate } from "@/lib/dates";
import { currentFormat } from "@/lib/format";
import { fromUnits, parseAmount, stripCurrency } from "@/lib/money";

/** The most rows one import takes. */
export const IMPORT_LIMIT = 500;

/** Which column holds what (-1: not in this file). */
export type Columns = {
  date: number;
  description: number;
  payee: number;
  /** One signed column: negative is money out. */
  amount: number;
  /** Says whether `amount` went out or came in ("Debit"/"Credit", "Af"/"Bij"). */
  direction: number;
  /** Or two columns. */
  moneyOut: number;
  moneyIn: number;
};

export type DateOrder = "dmy" | "mdy";

export type ImportedRow = { date: string; description: string; payee: string; amount: string };

const names: Record<keyof Columns, RegExp> = {
  date: /^(transaction |booking |posting )?(date|datum)/i,
  description: /description|omschrijving|memo|details|narrative|mededeling/i,
  payee: /payee|name|naam|merchant|counterparty|beneficiary/i,
  amount: /^(amount|bedrag)/i,
  direction: /^(deb[ie]t ?\/ ?credit|credit ?\/ ?deb[ie]t|af ?\/? ?bij|bij ?\/? ?af|direction|d\/c|c\/d)/i,
  moneyOut: /^(deb[ie]t|withdrawals?|money out|paid out|af|uit)( amount)?$/i,
  moneyIn: /^(credit|deposits?|money in|paid in|bij|in)( amount)?$/i,
};

/** A first guess from the header names; the user can change every choice. */
export function guessColumns(header: string[]): Columns {
  const find = (key: keyof Columns) => header.findIndex((name) => names[key].test(name.trim()));
  const columns = Object.fromEntries(Object.keys(names).map((key) => [key, find(key as keyof Columns)])) as Columns;
  if (columns.description < 0) columns.description = columns.payee;
  return columns;
}

const dateParts = (value: string) => value.trim().split(/[ T]/)[0].split(/[-/.]/);

/** Day or month first? Decided by a value only one reading allows, else day first. */
export function guessDateOrder(values: string[]): DateOrder {
  for (const value of values) {
    const [first, second] = dateParts(value).map(Number);
    if (first > 12 && first <= 31) return "dmy";
    if (second > 12) return "mdy";
  }
  return "dmy";
}

/** Month names by their first letters, in English and Dutch. */
const months = ["jan", "feb", "mar|mrt|maa", "apr", "may|mei", "jun", "jul", "aug", "sep", "oct|okt", "nov", "dec"];
const monthNumber = (name: string) => months.findIndex((names) => names.split("|").includes(name.slice(0, 3).toLowerCase())) + 1;

/** The date of these numbers, if there is one: February 31 is none. */
function isoDay(year: number, month: number, day: number) {
  // Two digits: "26" is 2026, "98" is 1998.
  const full = year < 70 ? 2000 + year : year < 100 ? 1900 + year : year;
  const pad = (n: number, length = 2) => String(n).padStart(length, "0");
  const date = `${pad(full, 4)}-${pad(month)}-${pad(day)}`;
  return isIsoDate(date) ? date : undefined;
}

/**
 * `2026-03-05`, `20260305`, `5-3-2026`, `03/05/26`, `5 Mar 2026` or `Mar 5, 2026` as an ISO date;
 * undefined if it is none.
 */
export function parseDate(value: string, order: DateOrder) {
  const text = value.trim();
  const dayFirst = /^(\d{1,2})[ ./-]*([a-z]{3,})[ ,./-]*(\d{4}|\d{2})\b/i.exec(text);
  if (dayFirst) return isoDay(Number(dayFirst[3]), monthNumber(dayFirst[2]), Number(dayFirst[1]));
  const monthFirst = /^([a-z]{3,})[ ./-]*(\d{1,2})[ ,./-]+(\d{4}|\d{2})\b/i.exec(text);
  if (monthFirst) return isoDay(Number(monthFirst[3]), monthNumber(monthFirst[1]), Number(monthFirst[2]));
  let parts = dateParts(text);
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (compact) parts = compact.slice(1);
  if (parts.length !== 3 || !parts.every((part) => /^\d+$/.test(part))) return undefined;
  const [year, month, day] =
    parts[0].length === 4
      ? parts.map(Number)
      : order === "dmy"
        ? [Number(parts[2]), Number(parts[1]), Number(parts[0])]
        : [Number(parts[2]), Number(parts[0]), Number(parts[1])];
  return isoDay(year, month, day);
}

/** A bank's amount, with its sign: `-€ 1.234,50`, `(12.00)` and `12,00-` are all negative. */
export function parseSigned(value: string, currency: string) {
  let text = stripCurrency(value.replace(/−/g, "-"), currency);
  const bracketed = /^\((.*)\)$/.exec(text);
  if (bracketed) text = bracketed[1];
  // A sign stands before or after a number. Inside it, it is something else: a date, a range.
  const [, before, number, after] = /^([+-]?)([^+()-]*)([+-]?)$/.exec(text) ?? [];
  if (!number || (before && after)) return undefined;
  const units = parseAmount(number, currency);
  return units === null ? undefined : bracketed || before === "-" || after === "-" ? -units : units;
}

/** "Debit", "Debet", "D", "DR", "Af", "Afschrijving", "Uit", "-"; and the other way. */
const goesOut = /^(-|d$|dr$|deb[ie]t|af|out|uit|withdraw|paid out|money out)/i;
const comesIn = /^(\+|c$|cr$|credit|bij|in|deposit|receive|ontvang|paid in|money in)/i;

/** The file's rows as transactions; rows that can't be read are returned with their index and the reason. */
export function toImportRows(rows: string[][], columns: Columns, order: DateOrder, currency: string) {
  const imported: ImportedRow[] = [];
  const skipped: { index: number; reason: string }[] = [];
  rows.forEach((cells, index) => {
    const cell = (column: number) => (column >= 0 ? (cells[column] ?? "").trim() : "");
    const skip = (reason: string) => skipped.push({ index, reason });

    const date = parseDate(cell(columns.date), order);
    if (!date) return skip(`“${cell(columns.date)}” is not a date`);

    let units: bigint | undefined;
    let text = cell(columns.amount);
    if (columns.amount >= 0) {
      units = parseSigned(text, currency);
      if (units !== undefined && columns.direction >= 0) {
        const way = cell(columns.direction);
        const out = goesOut.test(way);
        if (!out && !comesIn.test(way)) return skip(way ? `“${way}” doesn't say if money went out or came in` : "It doesn't say if money went out or came in");
        const size = units < 0n ? -units : units;
        units = out ? -size : size;
      }
    } else {
      // The side a row doesn't use is empty in one bank's file and 0.00 in another's.
      const sides = [cell(columns.moneyOut), cell(columns.moneyIn)];
      const [out, into] = sides.map((side) => parseSigned(side, currency));
      if (out || into) units = (into ?? 0n) - (out && out < 0n ? -out : (out ?? 0n));
      else {
        text = sides.find((side, i) => side && [out, into][i] === undefined) ?? (sides[0] || sides[1]);
        units = parseSigned(text, currency);
      }
    }
    if (units === undefined && !text) return skip("It has no amount");
    // A sign or brackets around it aren't what is wrong with it.
    if (units === undefined) return skip(currentFormat().amountError(text.replace(/[()−-]/g, ""), currency) ?? `“${text}” is not an amount`);
    if (units === 0n) return skip("The amount is zero");

    const payee = cell(columns.payee).slice(0, 120);
    const description = (cell(columns.description) || payee || "Imported transaction").replace(/\s+/g, " ").slice(0, 200);
    imported.push({ date, description, payee, amount: fromUnits(units) });
  });
  return { rows: imported, skipped };
}
