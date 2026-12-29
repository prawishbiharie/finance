import "server-only";

import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, max, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { financeAccount, financeEntry, financePosting, financeReconciliation, financeRecurring } from "@/db/schema";
import { addDays, daysBetween, monthStart, type IsoDate } from "@/lib/dates";
import { roundMoney, toUnits } from "@/lib/money";
import { unitsInBase, type Rates } from "@/server/queries";

/** How far back everyday spending is averaged. */
const DAYS = 90;

/**
 * Spending, per currency, that no recurring item or bill stands for, and the days it took:
 * expenses over the last three months less what was refunded, without those recorded from a
 * recurring item or paid to one by name. `everydayRate` makes it an amount a day.
 */
export async function everydaySpending(workspaceId: string, today: IsoDate, recurringNames: string[]) {
  const names = new Set(recurringNames.map((name) => name.trim().toLowerCase()));
  const spent = db
    .select({
      payee: financeEntry.counterparty,
      currency: financePosting.currency,
      total: sql<string>`sum(${financePosting.amount})`,
    })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(
      and(
        eq(financePosting.workspaceId, workspaceId),
        eq(financeAccount.type, "expense"),
        inArray(financeEntry.kind, ["expense", "refund"]),
        isNull(financeEntry.recurringId),
        // Today counts as one of the days.
        gte(financeEntry.date, addDays(today, 1 - DAYS)),
        lte(financeEntry.date, today),
      ),
    )
    .groupBy(financeEntry.counterparty, financePosting.currency);
  // Starting balances can be dated long before anything was recorded.
  const start = db
    .select({ first: sql<IsoDate | null>`min(${financeEntry.date})` })
    .from(financeEntry)
    .where(and(eq(financeEntry.workspaceId, workspaceId), ne(financeEntry.kind, "opening")));
  const [rows, [{ first }]] = await Promise.all([spent, start]);

  const counted = rows.filter((row) => !names.has((row.payee ?? "").trim().toLowerCase()));
  // Books younger than the window are averaged over their own length. Days without spending count.
  const days = Math.max(30, Math.min(DAYS, daysBetween(first ?? today, today) + 1));
  const totals = new Map<string, bigint>();
  for (const row of counted) totals.set(row.currency, (totals.get(row.currency) ?? 0n) + toUnits(row.total));
  return { totals, days };
}

/**
 * What that comes to a day, once it is all in one currency. Averaged last: a cent rounded per
 * currency per day would be off by a month's worth of them in a forecast.
 */
export const everydayRate = (total: bigint, days: number, currency: string) => (total > 0n ? roundMoney(total / BigInt(days), currency) : 0n);

/** What was actually paid each time a recurring item was recorded, newest first. */
export async function recordedPrices(workspaceId: string) {
  const rows = await db
    .select({
      recurringId: financeEntry.recurringId,
      date: financeEntry.date,
      currency: financePosting.currency,
      total: sql<string>`sum(${financePosting.amount})`,
    })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(and(eq(financePosting.workspaceId, workspaceId), eq(financeAccount.type, "expense"), isNotNull(financeEntry.recurringId)))
    .groupBy(financeEntry.id, financeEntry.recurringId, financeEntry.date, financePosting.currency)
    .orderBy(desc(financeEntry.date));
  const prices = new Map<string, { date: IsoDate; currency: string; units: bigint }[]>();
  for (const row of rows) {
    const list = prices.get(row.recurringId!) ?? [];
    list.push({ date: row.date, currency: row.currency, units: toUnits(row.total) });
    prices.set(row.recurringId!, list);
  }
  return prices;
}

/** The statement date each account was last checked against. */
export async function lastReconciled(workspaceId: string) {
  const rows = await db
    .select({ accountId: financeReconciliation.accountId, date: max(financeReconciliation.date) })
    .from(financeReconciliation)
    .where(eq(financeReconciliation.workspaceId, workspaceId))
    .groupBy(financeReconciliation.accountId);
  return new Map(rows.map((row) => [row.accountId, row.date as IsoDate]));
}

/** When anything was last added to the books. */
export async function lastRecorded(workspaceId: string) {
  const [row] = await db.select({ at: max(financeEntry.createdAt) }).from(financeEntry).where(eq(financeEntry.workspaceId, workspaceId));
  return row?.at ?? null;
}

/** How long a changed price stays worth mentioning. */
const CHANGE_DAYS = 31;

/**
 * Recurring payments whose latest amount differs from the usual one: the two before it when they
 * agree (bills that vary every time are left alone), or the expected amount when it is the first.
 */
export async function priceChanges(workspaceId: string, today: IsoDate) {
  const rows = await db
    .select({
      entryId: financeEntry.id,
      date: financeEntry.date,
      currency: financeEntry.currency,
      recurringId: financeRecurring.id,
      name: financeRecurring.name,
      frequency: financeRecurring.frequency,
      expected: financeRecurring.amount,
      expectedCurrency: financeRecurring.currency,
      total: sql<string>`sum(${financePosting.weight})`,
    })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .innerJoin(financeRecurring, eq(financeRecurring.id, financeEntry.recurringId))
    .where(and(eq(financeEntry.workspaceId, workspaceId), eq(financeRecurring.type, "expense"), eq(financeAccount.kind, "expense")))
    .groupBy(financeEntry.id, financeRecurring.id)
    .orderBy(desc(financeEntry.date), desc(financeEntry.createdAt));

  const series = new Map<string, typeof rows>();
  for (const row of rows) series.set(row.recurringId, [...(series.get(row.recurringId) ?? []), row]);

  return [...series.values()].flatMap(([latest, ...earlier]) => {
    if (daysBetween(latest.date, today) > CHANGE_DAYS) return [];
    const amount = toUnits(latest.total);
    const [before, older] = earlier.filter((row) => row.currency === latest.currency).map((row) => toUnits(row.total));
    if (older !== undefined && older !== before) return [];
    const usual = before ?? (latest.expectedCurrency === latest.currency ? toUnits(latest.expected) : undefined);
    if (usual === undefined || usual === amount) return [];
    const { entryId, recurringId, name, currency, frequency, expectedCurrency } = latest;
    return [{ entryId, recurringId, name, currency, amount, usual, frequency, expected: toUnits(latest.expected), expectedCurrency }];
  });
}

/** The largest single purchase of each expense category this month. */
export async function biggestPurchases(workspaceId: string, today: IsoDate, base: string, rates: Rates) {
  const rows = await db
    .select({
      categoryId: financePosting.accountId,
      date: financeEntry.date,
      payee: financeEntry.counterparty,
      description: financeEntry.description,
      currency: financeEntry.currency,
      total: sql<string>`sum(${financePosting.weight})`,
    })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(and(eq(financePosting.workspaceId, workspaceId), eq(financeAccount.type, "expense"), gte(financeEntry.date, monthStart(today)), lte(financeEntry.date, today)))
    .groupBy(financePosting.accountId, financeEntry.id);
  const biggest = new Map<string, { units: bigint; amount: bigint; currency: string; date: IsoDate; name: string }>();
  for (const row of rows) {
    const amount = toUnits(row.total);
    const units = unitsInBase(amount, row.currency, base, rates) ?? 0n;
    if (units <= (biggest.get(row.categoryId)?.units ?? 0n)) continue;
    biggest.set(row.categoryId, { units, amount, currency: row.currency, date: row.date as IsoDate, name: row.payee || row.description });
  }
  return biggest;
}

/** How far back a repeated transaction is still worth asking about. */
const DOUBLE_DAYS = 31;

/** Payments or income with the same payee, date, amount and account recorded more than once lately. */
export async function doubleEntries(workspaceId: string, today: IsoDate) {
  const rows = await db
    .select({
      id: financeEntry.id,
      date: financeEntry.date,
      kind: financeEntry.kind,
      payee: financeEntry.counterparty,
      currency: financePosting.currency,
      amount: financePosting.amount,
      accountId: financePosting.accountId,
      type: financeAccount.type,
    })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(
      and(
        eq(financePosting.workspaceId, workspaceId),
        inArray(financeEntry.kind, ["expense", "income"]),
        gte(financeEntry.date, addDays(today, -DOUBLE_DAYS)),
        lte(financeEntry.date, today),
      ),
    )
    .orderBy(financeEntry.id);
  // The side that isn't a category says what was paid and from where.
  const alike = new Map<string, { ids: string[]; payee: string; date: IsoDate; currency: string; units: bigint }>();
  for (const row of rows) {
    if (!row.payee?.trim() || row.type === "income" || row.type === "expense") continue;
    const units = toUnits(row.amount);
    const key = [row.payee.trim().toLowerCase(), row.date, row.kind, row.currency, units, row.accountId].join("|");
    const found = alike.get(key) ?? { ids: [], payee: row.payee, date: row.date as IsoDate, currency: row.currency, units: units < 0n ? -units : units };
    found.ids.push(row.id);
    alike.set(key, found);
  }
  return [...alike.values()].filter((found) => found.ids.length > 1);
}
