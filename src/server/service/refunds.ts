import "server-only";

import { and, asc, eq, inArray, ne } from "drizzle-orm";

import { financeAccount, financeEntry, financePosting } from "@/db/schema/ledger";
import { currentFormat } from "@/lib/format";
import { toUnits } from "@/lib/money";
import { derived } from "@/server/audit";

import { FinanceError, loadEntry, type Tx } from "./core";

/** What an entry is for: the sum of its debits, in the entry's currency. */
async function entryTotal(tx: Tx, entryId: string) {
  const rows = await tx
    .select({ weight: financePosting.weight })
    .from(financePosting)
    .where(eq(financePosting.entryId, entryId));
  return rows.reduce((sum, row) => (toUnits(row.weight) > 0n ? sum + toUnits(row.weight) : sum), 0n);
}

/** A refund fits its expense: same currency, not before it, and together they can't add up to more than it cost. */
export async function checkRefundLimit(tx: Tx, workspaceId: string, originalId: string, refund: { amount: bigint; currency: string; date: string }, editingId?: string) {
  const { amount, currency, date } = refund;
  // Locked, so two refunds at once can't both count what is left.
  const original = await loadEntry(tx, workspaceId, originalId, { lock: true });
  if (original.kind !== "expense" && original.kind !== "payable") throw new FinanceError("Only an expense can be refunded.");
  if (date < original.date) throw new FinanceError(`A refund can’t be dated before its expense (${currentFormat().date(original.date)}).`);
  if (original.currency !== currency) throw new FinanceError(`Record this refund in ${original.currency}, like the expense.`);
  const refunds = await tx
    .select({ id: financeEntry.id })
    .from(financeEntry)
    .where(and(eq(financeEntry.workspaceId, workspaceId), eq(financeEntry.refundOfId, originalId), editingId ? ne(financeEntry.id, editingId) : undefined));
  let left = await entryTotal(tx, originalId);
  for (const refund of refunds) left -= await entryTotal(tx, refund.id);
  if (amount > left) {
    throw new FinanceError(
      left > 0n ? `Only ${currentFormat().money(left, currency)} of that expense is left to refund.` : "That expense is already fully refunded.",
    );
  }
}

/** The other half: an expense, once changed, still fits the refunds recorded from it. */
export async function checkRefundsStillFit(tx: Tx, workspaceId: string, originalId: string) {
  const refunds = await tx
    .select({ id: financeEntry.id, currency: financeEntry.currency, date: financeEntry.date })
    .from(financeEntry)
    .where(and(eq(financeEntry.workspaceId, workspaceId), eq(financeEntry.refundOfId, originalId)))
    .orderBy(asc(financeEntry.date));
  if (refunds.length === 0) return;
  const original = await loadEntry(tx, workspaceId, originalId);
  const [first] = refunds;
  if (original.kind !== "expense" && original.kind !== "payable") {
    throw new FinanceError("A refund is recorded for this expense, so it has to stay one. Delete the refund first.");
  }
  if (original.currency !== first.currency) {
    throw new FinanceError(`A refund in ${first.currency} is recorded for this expense. Delete it first to change the currency.`);
  }
  if (original.date > first.date) {
    throw new FinanceError(`A refund on ${currentFormat().date(first.date)} is recorded for this expense, so it can’t be dated after that.`);
  }
  let refunded = 0n;
  for (const refund of refunds) refunded += await entryTotal(tx, refund.id);
  if (refunded > (await entryTotal(tx, originalId))) {
    throw new FinanceError("That is less than has already been refunded. Change or delete the refund first.");
  }
}

/** The one expense category an entry is on; none when it is split or not an expense. */
export async function soleExpenseCategory(tx: Tx, entryId: string) {
  const rows = await tx
    .select({ id: financeAccount.id })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .where(and(eq(financePosting.entryId, entryId), eq(financeAccount.kind, "expense")));
  return rows.length === 1 ? rows[0].id : undefined;
}

/**
 * Refunds follow their expense to its new category, or the old one would be left below zero.
 * Only what a refund gave back on the old category moves.
 */
export async function moveRefunds(tx: Tx, workspaceId: string, originalId: string, from: string, to: string) {
  if (from === to) return;
  const refunds = await tx
    .select({ id: financeEntry.id })
    .from(financeEntry)
    .where(and(eq(financeEntry.workspaceId, workspaceId), eq(financeEntry.refundOfId, originalId)));
  if (refunds.length === 0) return;
  await derived(tx, () =>
    tx
      .update(financePosting)
      .set({ accountId: to })
      .where(and(inArray(financePosting.entryId, refunds.map((refund) => refund.id)), eq(financePosting.accountId, from))),
  );
}
