import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { financeAccount, financeEntry, financeRecurring, type FinanceRecurring, type FlowType } from "@/db/schema/ledger";
import { daysBetween, type IsoDate } from "@/lib/dates";
import { roundMoney, toUnits } from "@/lib/money";
import { hasEnded, occurrences, perMonth } from "@/lib/recurring";

import type { Amounts } from "./amounts";
import { type DocumentWithStatus, listDocuments } from "./documents";
import { type Rates, sumInBase } from "./rates";
import { accountLabel } from "./account-label";

const payFrom = alias(financeAccount, "pay_from");

export type RecurringRow = FinanceRecurring & {
  /** The one it is on, or each it is split over, in the order of `splits`. */
  categories: { id: string; name: string; icon: string | null }[];
  accountName: string | null;
  accountCurrency: string | null;
  lastDate: IsoDate | null;
  ended: boolean;
};

/** Recurring items with their category, account and when one was last recorded. */
export async function listRecurring(workspaceId: string, { id }: { id?: string } = {}): Promise<RecurringRow[]> {
  const last = db
    .select({ recurringId: financeEntry.recurringId, lastDate: sql<string>`max(${financeEntry.date})`.as("last_date") })
    .from(financeEntry)
    .where(and(eq(financeEntry.workspaceId, workspaceId), sql`${financeEntry.recurringId} is not null`))
    .groupBy(financeEntry.recurringId)
    .as("last");
  const rows = await db
    .select({
      recurring: financeRecurring,
      accountName: accountLabel(payFrom),
      accountCurrency: payFrom.currency,
      lastDate: last.lastDate,
    })
    .from(financeRecurring)
    .leftJoin(payFrom, eq(payFrom.id, financeRecurring.accountId))
    .leftJoin(last, eq(last.recurringId, financeRecurring.id))
    .where(and(eq(financeRecurring.workspaceId, workspaceId), id ? eq(financeRecurring.id, id) : undefined))
    .orderBy(asc(financeRecurring.nextDate), asc(financeRecurring.name));
  const idsOf = (row: FinanceRecurring) => row.splits?.map((line) => line.categoryId) ?? [row.categoryId];
  const ids = [...new Set(rows.flatMap((row) => idsOf(row.recurring)))];
  const categories = new Map(
    ids.length
      ? (
          await db
            .select({ id: financeAccount.id, name: financeAccount.name, icon: financeAccount.icon })
            .from(financeAccount)
            .where(and(eq(financeAccount.workspaceId, workspaceId), inArray(financeAccount.id, ids)))
        ).map((row) => [row.id, row])
      : [],
  );
  return rows.map((row) => ({
    ...row.recurring,
    categories: idsOf(row.recurring).map((id) => categories.get(id)!),
    accountName: row.accountName,
    accountCurrency: row.accountCurrency,
    lastDate: row.lastDate,
    ended: hasEnded(row.recurring),
  }));
}

export async function getRecurring(workspaceId: string, id: string) {
  const [row] = await listRecurring(workspaceId, { id });
  return row;
}

/** Something expected to be paid or received: a recurring occurrence or an open bill or invoice. */
export type UpcomingItem = {
  key: string;
  type: FlowType;
  name: string;
  detail: string;
  date: IsoDate | null;
  /** Days until due (negative when overdue); null without a date. */
  dueIn: number | null;
  /** What is still to pay or receive, in `currency`. */
  amount: bigint;
  currency: string;
  /** Set for occurrences of a recurring item; only the first one can be recorded. */
  recurring?: { row: RecurringRow; actionable: boolean };
  /** Set for open bills and invoices. */
  document?: DocumentWithStatus;
};

/** Recurring occurrences up to `until` (overdue ones included) and every open bill and invoice. */
export async function upcoming(workspaceId: string, day: IsoDate, until: IsoDate): Promise<UpcomingItem[]> {
  const [series, payables, receivables] = await Promise.all([
    listRecurring(workspaceId),
    listDocuments(workspaceId, "payable", day),
    listDocuments(workspaceId, "receivable", day),
  ]);
  const items: UpcomingItem[] = [];
  for (const row of series) {
    occurrences(row, until, 520).forEach((date, index) => {
      items.push({
        key: `${row.id}:${date}`,
        type: row.type,
        name: row.name,
        detail: row.categories.map((category) => category.name).join(", "),
        date,
        dueIn: daysBetween(day, date),
        amount: toUnits(row.amount),
        currency: row.currency,
        recurring: { row, actionable: index === 0 },
      });
    });
  }
  for (const document of [...payables, ...receivables]) {
    items.push({
      key: document.id,
      type: document.kind === "payable" ? "expense" : "income",
      name: document.counterparty,
      detail: document.description,
      date: document.dueDate,
      dueIn: document.dueIn,
      amount: document.outstanding,
      currency: document.currency,
      document,
    });
  }
  // By date, undated last.
  return items.sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.name.localeCompare(b.name));
}

/** What upcoming items come to, to pay and to receive, in the base currency. */
export function summarizeUpcoming(items: UpcomingItem[], baseCurrency: string, rates: Rates) {
  const side = (type: FlowType) => {
    const own = items.filter((item) => item.type === type);
    const amounts = own.map((item): Amounts => new Map([[item.currency, item.amount]]));
    const undated = own.filter((item) => item.date === null).length;
    return { ...sumInBase(amounts, baseCurrency, rates), dated: own.length - undated, undated };
  };
  const toPay = side("expense");
  const toReceive = side("income");
  return {
    toPay,
    toReceive,
    overdue: items.filter((item) => item.dueIn !== null && item.dueIn < 0).length,
    missing: [...new Set([...toPay.missing, ...toReceive.missing])],
  };
}

/** What one recurring item comes to a month, in its own currency. */
export function monthlyAmount(row: Pick<RecurringRow, "currency" | "amount" | "frequency">): Amounts {
  return new Map([[row.currency, roundMoney(perMonth(toUnits(row.amount), row.frequency), row.currency)]]);
}
