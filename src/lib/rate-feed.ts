import { addDays, type IsoDate } from "@/lib/dates";
import { plainDecimal } from "@/lib/rates";

/**
 * What the public rate feed (Frankfurter, from central banks' figures; free, no key) is asked
 * for and how its answer is read. Only currency codes and dates ever leave the server.
 */

/** The days a currency still needs, as a first day to ask from; undefined when it is up to date. */
export function missingFrom(stored: { first: IsoDate; last: IsoDate } | undefined, start: IsoDate, today: IsoDate) {
  if (!stored || stored.first > start) return start;
  return stored.last < today ? addDays(stored.last, 1) : undefined;
}

/** What 1 `currency` is worth in `quote`, day by day. */
export function feedUrl(currency: string, quote: string, from: IsoDate, to: IsoDate) {
  const query = new URLSearchParams({ base: currency, quotes: quote, from, to });
  return `https://api.frankfurter.dev/v2/rates?${query}`;
}

/**
 * The answer read as rates of each day's base currency. Each currency is asked for on its own side
 * (1 USD = ? SRD), so the published figure is stored as it is: turning round the other side of the
 * pair, which is published to five digits, would lose some of them. Anything unreadable, or too
 * small to store, is left out.
 */
export function feedRates(body: unknown) {
  if (!Array.isArray(body)) return [];
  return body.flatMap((row: { date?: unknown; base?: unknown; rate?: unknown } | null) => {
    const { date, base, rate } = row ?? {};
    if (typeof date !== "string" || typeof base !== "string" || typeof rate !== "number" || !(rate > 0) || !Number.isFinite(rate)) return [];
    // Too small for the column, it would be stored as nothing.
    return rate >= 1e-15 && rate < 1e12 ? [{ date, currency: base, rate: plainDecimal(rate) }] : [];
  });
}
