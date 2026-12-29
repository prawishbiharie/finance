import { addDays, addMonths, type IsoDate } from "@/lib/dates";

type Goal = { accountId: string | null; currency: string; saved: bigint; target: bigint };

/**
 * Saved and target amounts of all goals, per currency. A goal counts no more than its target,
 * and money in one account counts once however many goals follow it.
 */
export function goalTotals(goals: Goal[]) {
  const saved = new Map<string, bigint>();
  const targets = new Map<string, bigint>();
  const add = (map: Map<string, bigint>, key: string, units: bigint) => map.set(key, (map.get(key) ?? 0n) + units);
  const min = (a: bigint, b: bigint) => (a < b ? a : b);
  const accounts = new Map<string, { currency: string; balance: bigint; target: bigint }>();

  for (const goal of goals) {
    add(targets, goal.currency, goal.target);
    if (!goal.accountId) {
      add(saved, goal.currency, min(goal.saved, goal.target));
      continue;
    }
    const key = `${goal.accountId}:${goal.currency}`;
    const account = accounts.get(key) ?? { currency: goal.currency, balance: goal.saved, target: 0n };
    account.target += goal.target;
    accounts.set(key, account);
  }
  // An overdrawn account has saved nothing, not less than nothing.
  for (const { currency, balance, target } of accounts.values()) add(saved, currency, balance > 0n ? min(balance, target) : 0n);
  return { saved, targets };
}

/** How far along a goal is, in whole percent: rounded down, so it never shows 100% before it is reached. */
export function goalPercent({ saved, target }: { saved: bigint; target: bigint }) {
  return target > 0n ? Math.max(0, Math.min(100, Number((saved * 100n) / target))) : 0;
}

/** The pace goes by the last six months: long enough to even out one good or bad month. */
const PACE_MONTHS = 6;

/** How many full months there are to go by, up to six: none before the account's first day. */
export function paceMonths(first: IsoDate | undefined, today: IsoDate) {
  let months = 0;
  while (first && months < PACE_MONTHS && addMonths(today, -(months + 1)) >= first) months++;
  return months;
}

/** Further off than this, a date says nothing. */
const FAR_MONTHS = 600n;

/**
 * When a goal is reached if its account keeps growing as it did: `grown` over the last `months`.
 * Null when it didn't grow; `reach` is null when that is over fifty years away.
 */
export function goalPace({ grown, months, left, today }: { grown: bigint; months: number; left: bigint; today: IsoDate }) {
  if (months < 1 || grown <= 0n) return null;
  const needed = left * BigInt(months);
  const whole = needed / grown;
  const reach = whole > FAR_MONTHS ? null : addDays(addMonths(today, Number(whole)), Number(((needed % grown) * 30n) / grown));
  return { perMonth: grown / BigInt(months), reach };
}
