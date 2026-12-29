/**
 * What is coming: cash day by day, and what of it is free to spend. Pure maths on amounts that
 * are already in one currency.
 */
import { addDays, daysBetween, type IsoDate } from "@/lib/dates";

/** Money expected to arrive (positive) or leave (negative) on a day. */
export type CashEvent = { date: IsoDate; units: bigint; name: string; accountId?: string };

export type Forecast = {
  days: IsoDate[];
  /** Cash at the end of each day. */
  balances: bigint[];
  lowest: { date: IsoDate; units: bigint };
  /** The first day each account would go below zero, soonest first. */
  shortfalls: { accountId: string; date: IsoDate; units: bigint }[];
};

/**
 * Walks `length` days on from today. Anything overdue happens today. `perDay` is everyday
 * spending that no item stands for, taken off each day after today.
 */
export function forecast({
  today,
  length,
  start,
  events,
  accounts = new Map(),
  perDay = 0n,
}: {
  today: IsoDate;
  length: number;
  start: bigint;
  events: CashEvent[];
  /** Balance now of the accounts to watch for running short. */
  accounts?: Map<string, bigint>;
  perDay?: bigint;
}): Forecast {
  const days: IsoDate[] = [];
  const balances: bigint[] = [];
  const running = new Map(accounts);
  const short = new Map<string, Forecast["shortfalls"][number]>();
  const byDay = new Map<IsoDate, CashEvent[]>();
  for (const event of events) {
    const date = event.date < today ? today : event.date;
    byDay.set(date, [...(byDay.get(date) ?? []), event]);
  }

  let total = start;
  for (let i = 0; i <= length; i++) {
    const date = addDays(today, i);
    if (i > 0) total -= perDay;
    // Money in before money out, so a salary covers the rent of the same day.
    for (const event of [...(byDay.get(date) ?? [])].sort((a, b) => (a.units > b.units ? -1 : 1))) {
      total += event.units;
      if (event.accountId !== undefined && running.has(event.accountId)) {
        running.set(event.accountId, running.get(event.accountId)! + event.units);
      }
    }
    for (const [accountId, units] of running) {
      if (units < 0n && !short.has(accountId)) short.set(accountId, { accountId, date, units });
    }
    days.push(date);
    balances.push(total);
  }

  const lowest = balances.reduce((low, units, i) => (units < low.units ? { date: days[i], units } : low), { date: today, units: balances[0] });
  return { days, balances, lowest, shortfalls: [...short.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}

/**
 * What can be spent before money next comes in: cash, less what is due before then, what goals
 * have put by and what is owed on cards. `until` is the next income day, or the end of the month.
 */
export function safeToSpend({
  today,
  until,
  cash,
  events,
  goals,
  cards,
}: {
  today: IsoDate;
  until: IsoDate;
  cash: bigint;
  events: CashEvent[];
  goals: bigint;
  cards: bigint;
}) {
  const due = events.filter((e) => e.units < 0n && e.date < until).reduce((sum, e) => sum - e.units, 0n);
  const safe = cash - due - goals - cards;
  const days = Math.max(1, daysBetween(today, until));
  return { safe, due, days, perDay: safe > 0n ? safe / BigInt(days) : 0n };
}
