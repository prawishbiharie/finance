import "server-only";

import { and, count, desc, eq, gt, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { financeEntry, financePosting } from "@/db/schema/ledger";
import { displaySign } from "@/lib/accounts";
import type { IsoDate } from "@/lib/dates";
import { settlementKinds } from "@/lib/labels";
import { toUnits } from "@/lib/money";

import { getAccount } from "./accounts";
import { settledBills } from "./documents";
import { PAGE_SIZE } from "./entries";

/** Postings of one account, newest first, with the running balance after each line. */
export async function accountLedger(workspaceId: string, accountId: string, { page = 1 }: { page?: number } = {}) {
  const account = await getAccount(workspaceId, accountId);
  if (!account) return undefined;
  const sign = displaySign(account.type);
  const running = sql<string>`sum(${financePosting.amount}) over (partition by ${financePosting.currency} order by ${financeEntry.date}, ${financeEntry.createdAt}, ${financePosting.id})`;

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        postingId: financePosting.id,
        amount: financePosting.amount,
        currency: financePosting.currency,
        running,
        entryId: financeEntry.id,
        date: financeEntry.date,
        kind: financeEntry.kind,
        description: financeEntry.description,
        counterparty: financeEntry.counterparty,
      })
      .from(financePosting)
      .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
      .where(and(eq(financePosting.workspaceId, workspaceId), eq(financePosting.accountId, accountId)))
      .orderBy(desc(financeEntry.date), desc(financeEntry.createdAt), desc(financePosting.id))
      .limit(PAGE_SIZE)
      .offset((Math.max(1, page) - 1) * PAGE_SIZE),
    db
      .select({ total: count() })
      .from(financePosting)
      .where(and(eq(financePosting.workspaceId, workspaceId), eq(financePosting.accountId, accountId))),
  ]);

  // A payment reads as the bill it paid, and opens it.
  const bills = await settledBills(
    workspaceId,
    rows.filter((row) => settlementKinds.includes(row.kind)).map((row) => row.entryId),
  );

  return {
    account,
    lines: rows.map((row) => {
      const bill = bills.get(row.entryId);
      return {
        ...row,
        entryId: bill?.entryId ?? row.entryId,
        description: bill?.description ?? row.description,
        amount: toUnits(row.amount) * sign,
        running: toUnits(row.running) * sign,
      };
    }),
    page: Math.max(1, page),
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

/**
 * What came onto a money account and what went off it, after one day and up to another, in the
 * account's own currency: `opening + in - out` is what its balance changed by between the ends of
 * those days. On a debt, `in` is what was paid back and `out` what was added to it.
 */
export async function accountMovements(workspaceId: string, accountId: string, { after, until }: { after: IsoDate; until: IsoDate }) {
  // Stored debit-positive: money in, or a debt going down, is above zero.
  const opening = sql`${financeEntry.kind} = 'opening'`;
  const [row] = await db
    .select({
      opening: sql<string>`coalesce(sum(${financePosting.amount}) filter (where ${opening}), 0)`,
      in: sql<string>`coalesce(sum(${financePosting.amount}) filter (where not ${opening} and ${financePosting.amount} > 0), 0)`,
      out: sql<string>`coalesce(-sum(${financePosting.amount}) filter (where not ${opening} and ${financePosting.amount} < 0), 0)`,
    })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(
      and(
        eq(financePosting.workspaceId, workspaceId),
        eq(financePosting.accountId, accountId),
        gt(financeEntry.date, after),
        lte(financeEntry.date, until),
      ),
    );
  return { opening: toUnits(row.opening), in: toUnits(row.in), out: toUnits(row.out) };
}
