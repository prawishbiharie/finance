import "server-only";

import { and, asc, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { financeAccount, type FinanceAccount, financeEntry, financePayee, financePosting, financeRecurring } from "@/db/schema/ledger";
import { bankOptions } from "@/lib/account-details";
import { accountKinds, displaySign } from "@/lib/accounts";
import { type IsoDate, today } from "@/lib/dates";
import { toUnits } from "@/lib/money";
import { getSettings } from "@/server/service/settings";

import { addTo, type Amounts } from "./amounts";
import { datedConverter, type Rates, sumInBase } from "./rates";

export type AccountWithBalance = FinanceAccount & {
  /** Display balance per currency: positive = money you have / owe / earned / spent, by type. */
  balances: Amounts;
  /** Has transactions or a recurring item, so it can be archived but not deleted. */
  used: boolean;
};

async function rawBalances(workspaceId: string, { until }: { until?: IsoDate } = {}): Promise<Map<string, Amounts>> {
  const rows = await db
    .select({
      accountId: financePosting.accountId,
      currency: financePosting.currency,
      total: sql<string>`sum(${financePosting.amount})`,
    })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(and(eq(financePosting.workspaceId, workspaceId), until ? lte(financeEntry.date, until) : undefined))
    .groupBy(financePosting.accountId, financePosting.currency);
  const balances = new Map<string, Amounts>();
  for (const row of rows) {
    const amounts = balances.get(row.accountId) ?? new Map();
    addTo(amounts, row.currency, toUnits(row.total));
    balances.set(row.accountId, amounts);
  }
  return balances;
}

/**
 * All accounts with their display balances as of today, sorted by name. An archived one that still
 * holds or owes money is always there: archiving hides an account, not what is on it.
 */
export async function listAccounts(workspaceId: string, { includeArchived = false } = {}): Promise<AccountWithBalance[]> {
  const settings = await getSettings(workspaceId);
  const [accounts, balances, posted, planned] = await Promise.all([
    db
      .select()
      .from(financeAccount)
      .where(eq(financeAccount.workspaceId, workspaceId))
      .orderBy(asc(financeAccount.name)),
    rawBalances(workspaceId, { until: settings ? today(settings.timeZone) : undefined }),
    db.selectDistinct({ id: financePosting.accountId }).from(financePosting).where(eq(financePosting.workspaceId, workspaceId)),
    db
      .select({ id: financeRecurring.categoryId, accountId: financeRecurring.accountId, splits: financeRecurring.splits })
      .from(financeRecurring)
      .where(eq(financeRecurring.workspaceId, workspaceId)),
  ]);
  const used = new Set([...posted.map((row) => row.id), ...planned.flatMap((row) => [row.id, row.accountId, ...(row.splits ?? []).map((line) => line.categoryId)])]);
  const listed = accounts.map((account) => {
    const sign = displaySign(account.type);
    const balancesOfAccount: Amounts = new Map();
    for (const [currency, units] of balances.get(account.id) ?? []) {
      if (units !== 0n) balancesOfAccount.set(currency, units * sign);
    }
    /** Whether anything is recorded or planned on it, which rules out deleting it. */
    return { ...account, balances: balancesOfAccount, used: used.has(account.id) };
  });
  if (includeArchived) return listed;
  return listed.filter((a) => !a.archivedAt || ((a.type === "asset" || a.type === "liability") && a.balances.size > 0));
}

/** Every account's display balance at the end of `day`, by account id. */
export async function balancesAt(workspaceId: string, day: IsoDate, accounts: AccountWithBalance[]) {
  const raw = await rawBalances(workspaceId, { until: day });
  const result = new Map<string, Amounts>();
  for (const account of accounts) {
    const sign = displaySign(account.type);
    const amounts: Amounts = new Map();
    for (const [currency, units] of raw.get(account.id) ?? []) if (units !== 0n) amounts.set(currency, units * sign);
    result.set(account.id, amounts);
  }
  return result;
}

/**
 * Net worth (assets minus liabilities, per currency) at the end of each of `days`, which must be
 * in ascending order. One query: the day-by-day movements, added up in order.
 */
export async function netWorthHistory(
  workspaceId: string,
  days: IsoDate[],
  types: ("asset" | "liability")[] = ["asset", "liability"],
  accountIds?: string[],
): Promise<Amounts[]> {
  if (days.length === 0) return [];
  const dated = await datedConverter(workspaceId);
  const rows = await db
    .select({
      accountId: financePosting.accountId,
      date: financeEntry.date,
      currency: financePosting.currency,
      total: sql<string>`sum(${financePosting.amount})`,
    })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .where(
      and(
        eq(financePosting.workspaceId, workspaceId),
        inArray(financeAccount.type, types),
        accountIds?.length ? inArray(financeAccount.id, accountIds) : undefined,
        lte(financeEntry.date, days[days.length - 1]),
      ),
    )
    .groupBy(financePosting.accountId, financeEntry.date, financePosting.currency)
    .orderBy(asc(financeEntry.date));

  // Stored debit-positive, so assets add and liabilities (credits) subtract by themselves.
  const running = new Map<string, { currency: string; units: bigint }>();
  const points: Amounts[] = [];
  let next = 0;
  for (const day of days) {
    while (next < rows.length && rows[next].date <= day) {
      const { accountId, currency, total } = rows[next];
      const key = `${accountId}:${currency}`;
      running.set(key, { currency, units: (running.get(key)?.units ?? 0n) + toUnits(total) });
      next++;
    }
    // What is held in other currencies is worth what it was worth on that day.
    const point: Amounts = new Map();
    // Each account on its own, as the account list converts it.
    for (const { currency, units } of running.values()) addTo(point, ...dated(units, currency, day));
    points.push(point);
  }
  return points;
}

/**
 * Each account's displayed balance in its own currency at the end of each of `days` (ascending),
 * for the trend lines and an account's own chart. Only accounts with a fixed currency.
 */
export async function accountTrends(workspaceId: string, days: IsoDate[], accounts: Pick<AccountWithBalance, "id" | "type" | "currency">[]) {
  const trends = new Map<string, bigint[]>();
  if (days.length === 0 || accounts.length === 0) return trends;
  const rows = await db
    .select({
      accountId: financePosting.accountId,
      currency: financePosting.currency,
      date: financeEntry.date,
      total: sql<string>`sum(${financePosting.amount})`,
    })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(
      and(
        eq(financePosting.workspaceId, workspaceId),
        inArray(
          financePosting.accountId,
          accounts.map((account) => account.id),
        ),
        lte(financeEntry.date, days[days.length - 1]),
      ),
    )
    .groupBy(financePosting.accountId, financePosting.currency, financeEntry.date)
    .orderBy(asc(financeEntry.date));

  for (const account of accounts) {
    if (!account.currency) continue;
    const own = rows.filter((row) => row.accountId === account.id && row.currency === account.currency);
    let running = 0n;
    let next = 0;
    trends.set(
      account.id,
      days.map((day) => {
        while (next < own.length && own[next].date <= day) running += toUnits(own[next++].total);
        return running * displaySign(account.type);
      }),
    );
  }
  return trends;
}

/** The date of each account's latest transaction up to `until`, by account id. */
export async function lastActivity(workspaceId: string, until: IsoDate): Promise<Map<string, IsoDate>> {
  const rows = await db
    .select({ accountId: financePosting.accountId, last: sql<IsoDate>`max(${financeEntry.date})` })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(and(eq(financePosting.workspaceId, workspaceId), lte(financeEntry.date, until)))
    .groupBy(financePosting.accountId);
  return new Map(rows.map((row) => [row.accountId, row.last]));
}

/** The date of the first transaction, if there is one; of one account when given. */
export async function firstEntryDate(workspaceId: string, accountId?: string): Promise<IsoDate | undefined> {
  const first = { first: sql<IsoDate | null>`min(${financeEntry.date})` };
  const [row] = accountId
    ? await db
        .select(first)
        .from(financePosting)
        .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
        .where(and(eq(financePosting.workspaceId, workspaceId), eq(financePosting.accountId, accountId)))
    : await db.select(first).from(financeEntry).where(eq(financeEntry.workspaceId, workspaceId));
  return row?.first ?? undefined;
}

export async function getAccount(workspaceId: string, id: string) {
  const [account] = await db
    .select()
    .from(financeAccount)
    .where(and(eq(financeAccount.id, id), eq(financeAccount.workspaceId, workspaceId)));
  return account;
}

/** Options for pickers: money accounts and categories. Archived ones only when they are in `keep`: chosen before. */
export async function accountOptions(workspaceId: string, { keep = [] }: { keep?: (string | null | undefined)[] } = {}) {
  const kept = keep.filter((id) => id != null);
  const rows = await db
    .select({
      id: financeAccount.id,
      name: financeAccount.name,
      kind: financeAccount.kind,
      currency: financeAccount.currency,
      icon: financeAccount.icon,
      balanceDate: financeAccount.balanceDate,
      cardFee: sql<string | null>`${financeAccount.details}->>'cardFee'`,
      archivedAt: financeAccount.archivedAt,
    })
    .from(financeAccount)
    .where(
      and(
        eq(financeAccount.workspaceId, workspaceId),
        or(isNull(financeAccount.archivedAt), kept.length ? inArray(financeAccount.id, kept) : undefined),
      ),
    )
    .orderBy(asc(financeAccount.name));
  const accounts = rows.map(({ archivedAt, ...account }) => ({ ...account, name: archivedAt ? `${account.name} (archived)` : account.name }));
  const group = (kind: string) => accountKinds[kind as keyof typeof accountKinds].group;
  return {
    money: accounts.filter((a) => group(a.kind) === "money"),
    expense: accounts.filter((a) => a.kind === "expense"),
    income: accounts.filter((a) => a.kind === "income"),
  };
}

/** Banks to choose from: the ones on your accounts and payees first. */
export async function bankChoices(workspaceId: string) {
  const [accounts, payees] = await Promise.all([
    db.select({ details: financeAccount.details }).from(financeAccount).where(eq(financeAccount.workspaceId, workspaceId)),
    db.selectDistinct({ bank: financePayee.bank }).from(financePayee).where(and(eq(financePayee.workspaceId, workspaceId), isNotNull(financePayee.bank))),
  ]);
  return bankOptions([...accounts, ...payees.map(({ bank }) => ({ details: { institution: bank! } }))]);
}

/** Assets minus liabilities per currency (money accounts plus open payables/receivables). */
export function netWorth(accounts: AccountWithBalance[]) {
  const amounts: Amounts = new Map();
  for (const account of accounts) {
    if (account.type !== "asset" && account.type !== "liability") continue;
    const sign = account.type === "asset" ? 1n : -1n;
    for (const [currency, units] of account.balances) addTo(amounts, currency, units * sign);
  }
  return amounts;
}

/** `netWorth` as one figure in the base currency: the sum of what each account is worth on its own. */
export function worthInBase(accounts: AccountWithBalance[], baseCurrency: string, rates: Rates) {
  const signed = accounts
    .filter((a) => a.type === "asset" || a.type === "liability")
    .map((a) => (a.type === "asset" ? a.balances : new Map([...a.balances].map(([currency, units]) => [currency, -units]))));
  return sumInBase(signed, baseCurrency, rates);
}
