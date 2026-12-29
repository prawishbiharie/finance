import { accountKinds } from "@/lib/accounts";
import { addDays, daysBetween, type IsoDate } from "@/lib/dates";
import { convert } from "@/lib/money";
import { rateOn, type DatedRate } from "@/lib/rates";

/** Fetched rates older than this are out of date (weekends and holidays have none). */
const STALE_DAYS = 5;

/** What the rate pages show for one currency: the rate today, its month and whether it is old. */
export function rateSummary(history: DatedRate[], today: IsoDate) {
  const current = rateOn(history, today);
  if (!current) return undefined;
  const monthAgo = addDays(today, -30);
  const prior = history[0].date <= monthAgo ? rateOn(history, monthAgo) : undefined;
  const manual = current.source === "manual";
  return {
    rate: current.rate,
    buyRate: current.buyRate ?? null,
    date: current.date as IsoDate,
    manual,
    stale: !manual && daysBetween(current.date as IsoDate, today) > STALE_DAYS,
    /** Change over 30 days in percent; null without a rate that old. */
    change: prior ? (Number(current.rate) / Number(prior.rate) - 1) * 100 : null,
  };
}

/** The rate on each day from `from` to `to`, thinned to at most `limit` points that keep the last. */
export function rateSeries(history: DatedRate[], from: IsoDate, to: IsoDate, limit = 180) {
  const first = history[0]?.date;
  if (!first) return [];
  const start = first > from ? (first as IsoDate) : from;
  const span = Math.max(0, daysBetween(start, to));
  const step = Math.max(1, Math.ceil(span / limit));
  const points: { date: IsoDate; value: number }[] = [];
  for (let back = 0; back <= span; back += step) {
    const date = addDays(to, -back);
    points.push({ date, value: Number(rateOn(history, date)!.rate) });
  }
  return points.reverse();
}

/** Money held per currency across money accounts; what is owed on cards and loans comes off. */
export function holdings(accounts: { kind: keyof typeof accountKinds; balances: Map<string, bigint> }[]) {
  const held = new Map<string, bigint>();
  for (const account of accounts) {
    const meta = accountKinds[account.kind];
    if (meta.group !== "money") continue;
    const sign = meta.type === "liability" ? -1n : 1n;
    for (const [currency, units] of account.balances) held.set(currency, (held.get(currency) ?? 0n) + units * sign);
  }
  return held;
}

/** Periods of the rate charts; without `days`, as far back as there are rates. */
export const rateRanges = [
  { key: "1m", label: "1 month", days: 30 },
  { key: "3m", label: "3 months", days: 91 },
  { key: "1y", label: "1 year", days: 365 },
  { key: "all", label: "All", days: undefined },
];

/** Highest, lowest and average published or own rate over the past year (or as far back as known). */
export function yearRange(history: DatedRate[], today: IsoDate) {
  const points = rateSeries(history, addDays(today, -365), today, 366);
  if (points.length < 2) return undefined;
  const values = points.map((point) => point.value);
  return {
    high: Math.max(...values),
    low: Math.min(...values),
    average: values.reduce((sum, value) => sum + value, 0) / values.length,
  };
}

export type Exchange = {
  id: string;
  date: IsoDate;
  from: { units: bigint; currency: string; account: string };
  to: { units: bigint; currency: string; account: string };
};

/**
 * What an exchange came to against the published rate of its day: the rate you got (of the
 * foreign currency in the base one) and, in the base currency, how much more or less than the
 * published rate would have given. Own rates are left out of "published".
 */
export function compareExchange(exchange: Exchange, base: string, histories: Map<string, DatedRate[]>) {
  const published = (currency: string) => {
    if (currency === base) return "1";
    const fetched = (histories.get(currency) ?? []).filter((rate) => rate.source !== "manual");
    // Not the first rate ever fetched standing in for a day long before it.
    return fetched.length > 0 && fetched[0].date <= exchange.date ? rateOn(fetched, exchange.date)!.rate : undefined;
  };
  const { from, to } = exchange;
  // The rate is quoted for the foreign side; between two foreign currencies, for what was given up.
  const quoted = from.currency === base ? to : from;
  const other = quoted === to ? from : to;
  const rate = Number(other.units) / Number(quoted.units);
  const [given, received] = [published(from.currency), published(to.currency)];
  if (!given || !received) return { quoted: quoted.currency, in: other.currency, rate, published: undefined, difference: undefined };
  return {
    quoted: quoted.currency,
    in: other.currency,
    rate,
    published: Number(published(quoted.currency)) / Number(published(other.currency)),
    difference: convert(to.units, received, base) - convert(from.units, given, base),
  };
}
