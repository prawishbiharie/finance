import "server-only";

import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { financeAccount, financeEntry, financePosting, type FlowType } from "@/db/schema/ledger";
import { categoryIcon, displaySign } from "@/lib/accounts";
import { addMonths, type IsoDate, monthRange, monthStart } from "@/lib/dates";
import { toUnits } from "@/lib/money";

import { addTo, type Amounts } from "./amounts";
import { onAccounts } from "./entries";
import { datedConverter, type Rates, unitsInBase } from "./rates";

/** Income and expenses per currency between two dates (inclusive), by category. */
export async function flows(workspaceId: string, from: IsoDate, to: IsoDate, accountIds?: string[]) {
  const dated = await datedConverter(workspaceId);
  const rows = await db
    .select({
      accountId: financeAccount.id,
      name: financeAccount.name,
      type: financeAccount.type,
      currency: financePosting.currency,
      date: financeEntry.date,
      total: financePosting.amount,
    })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(
      and(
        eq(financePosting.workspaceId, workspaceId),
        inArray(financeAccount.type, ["income", "expense"]),
        gte(financeEntry.date, from),
        lte(financeEntry.date, to),
        accountIds?.length ? onAccounts(accountIds) : undefined,
      ),
    );

  const income: Amounts = new Map();
  const expenses: Amounts = new Map();
  const categories: { accountId: string; name: string; type: "income" | "expense"; currency: string; units: bigint }[] = [];
  for (const row of rows) {
    const type = row.type as "income" | "expense";
    const [currency, units] = dated(toUnits(row.total) * displaySign(type), row.currency, row.date);
    addTo(type === "income" ? income : expenses, currency, units);
    categories.push({ accountId: row.accountId, name: row.name, type, currency, units });
  }
  return { income, expenses, categories };
}

/** Spending per day (expense categories, refunds netted) between two dates, per currency. */
export async function dailySpending(workspaceId: string, from: IsoDate, to: IsoDate, accountIds?: string[]) {
  const dated = await datedConverter(workspaceId);
  const rows = await db
    .select({
      date: financeEntry.date,
      currency: financePosting.currency,
      total: financePosting.amount,
    })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(
      and(
        eq(financePosting.workspaceId, workspaceId),
        eq(financeAccount.type, "expense"),
        gte(financeEntry.date, from),
        lte(financeEntry.date, to),
        accountIds?.length ? onAccounts(accountIds) : undefined,
      ),
    );
  const days = new Map<IsoDate, Amounts>();
  for (const row of rows) {
    const amounts = days.get(row.date) ?? new Map();
    addTo(amounts, ...dated(toUnits(row.total), row.currency, row.date));
    days.set(row.date, amounts);
  }
  return days;
}

/** Income and expenses for this month (in the user's time zone). */
export async function monthFlows(workspaceId: string, day: IsoDate) {
  const { start, end } = monthRange(day);
  return { start, end, ...(await flows(workspaceId, start, end)) };
}

export type MonthTotals = { month: IsoDate; income: Amounts; expenses: Amounts };

/** Income and expenses per calendar month between two dates, every month present (oldest first). */
export async function monthlyFlows(workspaceId: string, from: IsoDate, to: IsoDate, accountIds?: string[]): Promise<MonthTotals[]> {
  const dated = await datedConverter(workspaceId);
  const rows = await db
    .select({
      type: financeAccount.type,
      currency: financePosting.currency,
      date: financeEntry.date,
      total: financePosting.amount,
    })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(
      and(
        eq(financePosting.workspaceId, workspaceId),
        inArray(financeAccount.type, ["income", "expense"]),
        gte(financeEntry.date, from),
        lte(financeEntry.date, to),
        accountIds?.length ? onAccounts(accountIds) : undefined,
      ),
    );

  const months: MonthTotals[] = [];
  for (let m = monthStart(from); m <= to; m = addMonths(m, 1)) months.push({ month: m, income: new Map(), expenses: new Map() });
  const byMonth = new Map(months.map((m) => [m.month, m]));
  for (const row of rows) {
    const target = byMonth.get(monthStart(row.date));
    if (!target) continue;
    const type = row.type as "income" | "expense";
    addTo(type === "income" ? target.income : target.expenses, ...dated(toUnits(row.total) * displaySign(type), row.currency, row.date));
  }
  return months;
}

export type BreakdownRow = { key: string; name: string; icon?: string; color?: number | null; accountId?: string; currency: string; units: bigint; entryId: string };

/** Income or spending between two dates, per category or per payee, in each currency. */
export async function breakdown(
  workspaceId: string,
  { from, to, type, by, accountIds }: { from: IsoDate; to: IsoDate; type: FlowType; by: "category" | "payee"; accountIds?: string[] },
): Promise<BreakdownRow[]> {
  const conditions = and(
    eq(financePosting.workspaceId, workspaceId),
    eq(financeAccount.type, type),
    gte(financeEntry.date, from),
    lte(financeEntry.date, to),
    accountIds?.length ? onAccounts(accountIds) : undefined,
  );
  const total = financePosting.amount;
  const entryId = financePosting.entryId;
  const sign = displaySign(type);
  const dated = await datedConverter(workspaceId);
  const amount = (row: { total: string; currency: string; date: IsoDate }) => {
    const [currency, units] = dated(toUnits(row.total) * sign, row.currency, row.date);
    return { currency, units };
  };

  if (by === "category") {
    const rows = await db
      .select({ id: financeAccount.id, name: financeAccount.name, kind: financeAccount.kind, icon: financeAccount.icon, color: financeAccount.color, currency: financePosting.currency, date: financeEntry.date, total, entryId })
      .from(financePosting)
      .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
      .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
      .where(conditions);
    return rows.map((row) => ({
      key: `${row.id}:${row.currency}`,
      name: row.name,
      icon: categoryIcon(row.icon, row.kind),
      color: row.color,
      accountId: row.id,
      ...amount(row),
      entryId: row.entryId,
    }));
  }

  const payee = sql<string>`coalesce(nullif(trim(${financeEntry.counterparty}), ''), '')`;
  const rows = await db
    .select({ payee, currency: financePosting.currency, date: financeEntry.date, total, entryId })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(conditions);
  return rows.map((row) => ({
    key: `${row.payee}:${row.currency}`,
    name: row.payee,
    ...amount(row),
    entryId: row.entryId,
  }));
}

/** `breakdown` in the base currency, one row per category or payee, largest first. */
export async function breakdownInBase(
  workspaceId: string,
  options: Parameters<typeof breakdown>[1],
  baseCurrency: string,
  rates: Rates,
) {
  const rows = await breakdown(workspaceId, options);
  const merged = new Map<string, { id: string; name: string; icon?: string; color?: number | null; accountId?: string; units: bigint; ids: Set<string> }>();
  const missing = new Set<string>();
  // A split is one transaction however many categories it is on.
  const all = new Set<string>();
  let refunded = 0n;
  for (const row of rows) {
    const units = unitsInBase(row.units, row.currency, baseCurrency, rates);
    if (units === undefined) {
      if (row.units !== 0n) missing.add(row.currency);
      continue;
    }
    const id = row.accountId ?? row.name;
    const item = merged.get(id) ?? { id, name: row.name, icon: row.icon, color: row.color, accountId: row.accountId, units: 0n, ids: new Set<string>() };
    item.units += units;
    item.ids.add(row.entryId);
    all.add(row.entryId);
    if (units < 0n) refunded -= units;
    merged.set(id, item);
  }
  const items = [...merged.values()]
    .map(({ ids, ...item }) => ({ ...item, entries: ids.size }))
    .sort((a, b) => (b.units > a.units ? 1 : b.units < a.units ? -1 : 0));
  return { items, total: items.reduce((sum, item) => sum + item.units, 0n), entries: all.size, refunded, missing: [...missing] };
}
