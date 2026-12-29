import "server-only";

import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { z } from "zod";

import { db } from "@/db";
import { financeAccount, financeAttachment, financeEntry, financeEntryTag, financePosting } from "@/db/schema/ledger";
import { feeCategory, feeOn } from "@/lib/card-fee";
import { currentFormat } from "@/lib/format";
import { buildExpense, buildSettlement } from "@/lib/ledger";
import { applyRules } from "@/lib/rules";
import { type flowSchema, settleDateError, type settleSchema, type transferSchema } from "@/lib/schemas";
import { change } from "@/server/audit";
import { putAwayFiles } from "@/server/files";
import { listRules, ruleAmounts } from "@/server/rules";

import { draft, FinanceError, loadAccount, loadEntry, refuseFutureDate, systemAccount, type Tx, units } from "./core";
import { creatingEntryId, lockDocument, outstanding } from "./documents";
import { removeEntry } from "./remove-entry";
import { attachFiles, writeEntry } from "./write-entry";
import { writeFlow, writeTransfer } from "./write-flow";

/**
 * Records (or, with `entryId`, rewrites) an expense, income or refund, on one category or split
 * over several. Left unsettled, an expense or income becomes a payable or receivable document
 * that is paid later with `settleDocument`.
 */
export async function recordFlow(workspaceId: string, input: z.output<typeof flowSchema>, entryId?: string) {
  // Read before the transaction opens: inside one, a second connection would be needed.
  if (input.settled) await refuseFutureDate(workspaceId, input.date);
  // A rule may tidy the payee's name on a new transaction; its category and tags the form filled in.
  if (!entryId && input.type !== "refund") {
    const [rules, inBase] = await Promise.all([listRules(workspaceId), ruleAmounts(workspaceId)]);
    const { payee } = applyRules(rules, {
      type: input.type,
      payee: input.counterparty,
      description: input.description,
      amount: inBase(units(input.amount, input.currency)!, input.currency, input.date),
    });
    if (payee) input = { ...input, counterparty: payee };
  }
  return change(entryId ? "transaction.edit" : "transaction.add", (tx) => writeFlow(tx, workspaceId, input, entryId));
}

export async function recordTransfer(workspaceId: string, input: z.output<typeof transferSchema>, entryId?: string) {
  await refuseFutureDate(workspaceId, input.date);
  return change(entryId ? "transaction.edit" : "transaction.add", (tx) => writeTransfer(tx, workspaceId, input, entryId));
}

/** Pays (part of) a payable or collects (part of) a receivable. */
export async function settleDocument(workspaceId: string, input: z.output<typeof settleSchema>) {
  await refuseFutureDate(workspaceId, input.date);
  return change("bill.pay", async (tx) => {
    const document = await lockDocument(tx, workspaceId, input.documentId);
    if (input.date < document.issueDate) throw new FinanceError(settleDateError(document.kind, document.issueDate));

    const amount = units(input.amount, document.currency)!;
    const open = await outstanding(tx, document.id, document.kind);
    if (open <= 0n) throw new FinanceError("This item is already settled.");
    if (amount > open) {
      throw new FinanceError(`Only ${currentFormat().money(open, document.currency)} is still unpaid.`);
    }

    const openItems = await systemAccount(tx, workspaceId, document.kind);
    const account = await loadAccount(tx, workspaceId, input.accountId);
    const accountAmount = units(input.accountAmount, account.currency ?? undefined);
    const entryDraft = draft(() =>
      buildSettlement({
        documentKind: document.kind,
        documentId: document.id,
        documentCurrency: document.currency,
        openItems,
        account,
        amount,
        accountAmount,
      }),
    );
    const verb = document.kind === "payable" ? "Paid" : "Received";
    const id = await writeEntry(
      tx,
      workspaceId,
      {
        date: input.date,
        description: `${verb}: ${document.description}`,
        counterparty: document.counterparty,
        inOpening: input.inOpening,
      },
      entryDraft,
    );
    // The payment shows inside the bill, so its files go on the bill (and outlive an undo).
    const billId = (await creatingEntryId(tx, document.id)) ?? id;
    await attachFiles(tx, workspaceId, billId, input.fileIds);
    if (input.cardFee && document.kind === "payable") {
      const charged = account.currency === document.currency ? amount : accountAmount!;
      await writeCardFee(tx, workspaceId, { ...input, description: document.description, paymentId: id, billId, account, charged });
    }
    return id;
  });
}

/**
 * What the card charged on top of a bill's payment: an expense of its own, in the card's currency,
 * as a payment is not in the lists and totals. `charged` is what the card paid without it.
 */
async function writeCardFee(
  tx: Tx,
  workspaceId: string,
  fee: { paymentId: string; billId: string; description: string; date: string; inOpening?: boolean; account: Awaited<ReturnType<typeof loadAccount>>; charged: bigint },
) {
  const { account, billId } = fee;
  const percent = account.details?.cardFee;
  if (!percent || !account.currency) throw new FinanceError(`${account.name} has no card fee.`);
  const currency = account.currency;
  const amount = feeOn(fee.charged, percent, currency);
  if (amount === 0n) return;

  const categories = await tx
    .select()
    .from(financeAccount)
    .where(and(eq(financeAccount.workspaceId, workspaceId), eq(financeAccount.kind, "expense"), isNull(financeAccount.archivedAt)))
    .orderBy(asc(financeAccount.name));
  // Without a category for fees, it goes with the bill's own.
  const [own] = await tx
    .select({ category: financeAccount })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .where(and(eq(financePosting.entryId, billId), eq(financeAccount.kind, "expense")))
    .orderBy(asc(financePosting.id))
    .limit(1);
  const tags = await tx.select({ id: financeEntryTag.tagId }).from(financeEntryTag).where(eq(financeEntryTag.entryId, billId));
  const entryDraft = draft(() =>
    buildExpense({ currency, lines: [{ category: feeCategory(categories) ?? own.category, amount }], settled: true, account }),
  );
  await writeEntry(
    tx,
    workspaceId,
    {
      date: fee.date,
      description: `Card fee: ${fee.description}`.slice(0, 200),
      inOpening: fee.inOpening,
      feeOfId: fee.paymentId,
      tagIds: tags.map((tag) => tag.id),
    },
    entryDraft,
  );
}

export async function deleteEntry(workspaceId: string, entryId: string) {
  await change("transaction.delete", (tx) => removeEntry(tx, workspaceId, entryId));
}

export async function deleteDocument(workspaceId: string, documentId: string) {
  const [row] = await db
    .select({ entryId: financePosting.entryId })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(
      and(
        eq(financePosting.documentId, documentId),
        eq(financePosting.workspaceId, workspaceId),
        inArray(financeEntry.kind, ["payable", "receivable"]),
      ),
    );
  if (!row) throw new FinanceError("That item does not exist.");
  await deleteEntry(workspaceId, row.entryId);
}

export async function addAttachments(workspaceId: string, entryId: string, fileIds: string[]) {
  await change("file.add", async (tx) => {
    await loadEntry(tx, workspaceId, entryId);
    await attachFiles(tx, workspaceId, entryId, fileIds);
  });
}

/** Takes a file off a transaction. It is kept a while, so it can come back. */
export async function removeAttachment(workspaceId: string, entryId: string, fileId: string) {
  await change("file.remove", async (tx) => {
    await loadEntry(tx, workspaceId, entryId);
    await tx
      .delete(financeAttachment)
      .where(and(eq(financeAttachment.entryId, entryId), eq(financeAttachment.fileId, fileId)));
    await putAwayFiles(tx, workspaceId, [fileId]);
  });
}
