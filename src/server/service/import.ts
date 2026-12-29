import "server-only";

import { and, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import type { z } from "zod";

import { db } from "@/db";
import { financeAccount, financeEntry, financePayee, financePosting } from "@/db/schema/ledger";
import { addDays, daysBetween } from "@/lib/dates";
import { toInputValue, toUnits } from "@/lib/money";
import { payeeCalled, payeeDefault } from "@/lib/payees";
import { applyRules } from "@/lib/rules";
import { importPreviewSchema, importSchema } from "@/lib/schemas";
import { change, nameChange } from "@/server/audit";
import { listRules, ruleAmounts } from "@/server/rules";

import { FinanceError, refuseFutureDate } from "./core";
import { writeFlow, writeTransfer } from "./write-flow";

/** How long a bank can take over a transfer: its two statements may be this many days apart. */
const TRANSFER_DAYS = 5;

/**
 * What an import would run into: which rows look recorded already, and the category last used for
 * the same payee or description. Changes nothing.
 */
export async function previewImport(workspaceId: string, input: z.output<typeof importPreviewSchema>) {
  const account = await importAccount(db, workspaceId, input.accountId);
  const dates = input.rows.map((row) => row.date).sort();
  const [rules, inBase] = await Promise.all([listRules(workspaceId), ruleAmounts(workspaceId)]);
  const defaults = await db
    .select({ name: financePayee.name, categoryId: financeAccount.id, accountId: financePayee.accountId, type: financeAccount.type })
    .from(financePayee)
    .innerJoin(financeAccount, eq(financeAccount.id, financePayee.categoryId))
    .where(and(eq(financePayee.workspaceId, workspaceId), isNull(financeAccount.archivedAt)));
  const [payees, existing, past] = await Promise.all([
    db.select({ name: financePayee.name, aliases: financePayee.aliases }).from(financePayee).where(eq(financePayee.workspaceId, workspaceId)),
    db
      .select({ entryId: financeEntry.id, feeOfId: financeEntry.feeOfId, date: financeEntry.date, amount: financePosting.amount, kind: financeEntry.kind })
      .from(financePosting)
      .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
      .where(
        and(
          eq(financePosting.accountId, account.id),
          gte(financeEntry.date, addDays(dates[0], -TRANSFER_DAYS)),
          lte(financeEntry.date, addDays(dates[dates.length - 1], TRANSFER_DAYS)),
        ),
      ),
    db
      .select({
        description: financeEntry.description,
        payee: financeEntry.counterparty,
        categoryId: financeAccount.id,
        type: financeAccount.type,
      })
      .from(financePosting)
      .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
      .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
      .where(
        and(
          eq(financePosting.workspaceId, workspaceId),
          inArray(financeAccount.type, ["income", "expense"]),
          isNull(financeAccount.archivedAt),
        ),
      )
      // The largest part of a split speaks for it, not the card fee.
      .orderBy(desc(financeEntry.date), desc(sql`abs(${financePosting.weight})`))
      .limit(2000),
  ]);

  // Stored debit-positive, which for a money account is the bank's own sign. Each recorded line
  // answers for one row, so two equal coffees on one day with one already recorded flags only one.
  const lines = existing.map((line) => ({ ...line, units: toUnits(line.amount), used: false }));
  const rows = input.rows.map((row) => ({ date: row.date, amount: toUnits(row.amount) }));
  const exact = rows.map((row) => {
    const line = lines.find((l) => !l.used && l.date === row.date && l.units === row.amount);
    if (line) line.used = true;
    return Boolean(line);
  });
  // A bill's payment and the card's fee on it are recorded apart; the bank may show them as one.
  rows.forEach((row, index) => {
    if (exact[index]) return;
    for (const payment of lines.filter((l) => !l.used && l.kind === "payment" && l.date === row.date)) {
      const fees = lines.filter((l) => !l.used && l.feeOfId === payment.entryId);
      if (fees.length === 0 || fees.reduce((sum, fee) => sum + fee.units, payment.units) !== row.amount) continue;
      for (const line of [payment, ...fees]) line.used = true;
      exact[index] = true;
      return;
    }
  });
  // A transfer is recorded once, on one bank's date: this bank may show money arriving days after
  // it was sent, or leaving days before it was recorded as arriving. Exact matches go first.
  const late = rows.map((row, index) => {
    if (exact[index]) return undefined;
    const apart = (date: string) => (row.amount > 0n ? daysBetween(date, row.date) : daysBetween(row.date, date));
    const [line] = lines
      .filter((l) => !l.used && l.kind === "transfer" && l.units === row.amount && apart(l.date) > 0 && apart(l.date) <= TRANSFER_DAYS)
      .sort((a, b) => apart(a.date) - apart(b.date));
    if (line) line.used = true;
    return line?.date;
  });
  const same = (a: string | null, b: string) => Boolean(b) && a?.toLowerCase() === b.toLowerCase();

  return input.rows.map((row, index) => {
    const amount = rows[index].amount;
    const type = amount < 0n ? "expense" : "income";
    const payee = payeeCalled(payees, row.payee)?.name ?? row.payee;
    const match = past.find((p) => p.type === type && (same(p.payee, payee) || same(p.description, row.description)));
    // A rule says what it should be; history is the guess when no rule does.
    const ruled = applyRules(rules, {
      type,
      payee,
      written: row.payee,
      description: row.description,
      amount: inBase(amount < 0n ? -amount : amount, account.currency, row.date),
    });
    return {
      duplicate: exact[index] || late[index] !== undefined,
      /** Set when it matches a transfer recorded on another day. */
      transferDate: late[index],
      categoryId:
        ruled.categoryId ??
        payeeDefault(defaults.filter((p) => p.type === type), ruled.payee ?? payee)?.categoryId ??
        match?.categoryId,
      payee: ruled.payee ?? payee,
      tagIds: ruled.tagIds,
    };
  });
}

async function importAccount(executor: Pick<typeof db, "select">, workspaceId: string, id: string) {
  const [account] = await executor
    .select()
    .from(financeAccount)
    .where(and(eq(financeAccount.id, id), eq(financeAccount.workspaceId, workspaceId), isNull(financeAccount.archivedAt)));
  if (!account?.currency) throw new FinanceError("Choose a bank, cash, card or loan account.");
  return { ...account, currency: account.currency };
}

/** Records every row of a bank file on one account, all or nothing. */
export async function importTransactions(workspaceId: string, input: z.output<typeof importSchema>) {
  await refuseFutureDate(workspaceId, input.rows.map((row) => row.date).sort().at(-1)!);
  return change("transaction.import", async (tx) => {
    const account = await importAccount(tx, workspaceId, input.accountId);
    await nameChange(tx, "transaction.import", { what: account.name });
    for (const row of input.rows) {
      const signed = toUnits(row.amount);
      const out = signed < 0n;
      const amount = toInputValue(out ? -signed : signed);
      const shared = { date: row.date, description: row.description, notes: "", fileIds: [], tagIds: row.tagIds, inOpening: input.keepBalance };
      if (row.target.kind === "transfer") {
        const other = await importAccount(tx, workspaceId, row.target.id);
        if (other.currency !== account.currency) throw new FinanceError("Transfers can only be imported between accounts in one currency.");
        const [fromAccountId, toAccountId] = out ? [account.id, other.id] : [other.id, account.id];
        await writeTransfer(tx, workspaceId, { ...shared, fromAccountId, toAccountId, amount, toAmount: "" });
      } else {
        const type = row.target.kind === "refund" ? "refund" : out ? "expense" : "income";
        if (type === "refund" && out) throw new FinanceError("A refund is money coming in.");
        await writeFlow(tx, workspaceId, {
          ...shared,
          type,
          amount,
          currency: account.currency,
          counterparty: row.payee,
          categoryId: row.target.id,
          splits: [],
          settled: true,
          accountId: account.id,
          accountAmount: "",
          dueDate: "",
        });
      }
    }
    return input.rows.length;
  });
}
