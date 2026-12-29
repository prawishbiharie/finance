import "server-only";

import { eq } from "drizzle-orm";
import type { z } from "zod";

import { type DocumentKind, financeDocument } from "@/db/schema/ledger";
import { currentFormat } from "@/lib/format";
import { buildExpense, buildIncome, buildRefund, buildTransfer, type CategoryLine } from "@/lib/ledger";
import { fromUnits, toUnits } from "@/lib/money";
import type { flowSchema, transferSchema } from "@/lib/schemas";

import { draft, FinanceError, loadAccount, loadEntry, systemAccount, type Tx, units } from "./core";
import { createdDocumentId, firstPaymentDate, lockDocument, outstanding } from "./documents";
import { knownPayee } from "./payees";
import { checkRefundLimit, checkRefundsStillFit, moveRefunds, soleExpenseCategory } from "./refunds";
import { accountsOf, attachFiles, writeEntry } from "./write-entry";

/** The category lines of an amount: its split, or the whole amount on one category. */
export async function categoryLines(
  tx: Tx,
  workspaceId: string,
  input: Pick<z.output<typeof flowSchema>, "amount" | "currency" | "categoryId" | "splits">,
  keep: (string | null | undefined)[],
) {
  const amount = units(input.amount, input.currency)!;
  const parts = input.splits.length > 0 ? input.splits : [{ categoryId: input.categoryId ?? "", amount: input.amount }];
  if (input.splits.length === 1) throw new FinanceError("A split needs at least two lines.");
  const lines: CategoryLine[] = [];
  for (const part of parts) {
    lines.push({
      category: await loadAccount(tx, workspaceId, part.categoryId, { keep }),
      amount: units(part.amount, input.currency)!,
    });
  }
  const sum = lines.reduce((total, line) => total + line.amount, 0n);
  if (sum !== amount) {
    throw new FinanceError(`The lines add up to ${currentFormat().money(sum, input.currency)}, not ${currentFormat().money(amount, input.currency)}.`);
  }
  return { amount, lines };
}

export async function writeFlow(
  tx: Tx,
  workspaceId: string,
  input: z.output<typeof flowSchema>,
  entryId?: string,
  recurring?: { id: string; occurrence: string },
) {
  const refund = input.type === "refund";
  if (refund && !input.settled) throw new FinanceError("Record a refund once the money is back.");
  // Editing something else about a transaction must not fail on an account archived since.
  const keep = entryId ? await accountsOf(tx, [entryId]) : [];
  const { amount, lines } = await categoryLines(tx, workspaceId, input, keep);
  const documentKind: DocumentKind = input.type === "income" ? "receivable" : "payable";
  const account = input.settled ? await loadAccount(tx, workspaceId, input.accountId, { keep }) : undefined;
  const openItems = input.settled ? undefined : await systemAccount(tx, workspaceId, documentKind);

  input = { ...input, counterparty: await knownPayee(tx, workspaceId, input.counterparty, entryId) };

  // Editing: check what happens to a document this entry created earlier.
  let documentId: string | undefined;
  if (entryId) {
    const existing = await loadEntry(tx, workspaceId, entryId);
    if (!["expense", "income", "payable", "receivable", "refund"].includes(existing.kind)) {
      throw new FinanceError("This transaction cannot be edited here.");
    }
    if ((existing.kind === "refund") !== refund) {
      throw new FinanceError("A refund stays a refund. Delete it and record it again to change that.");
    }
    documentId = await createdDocumentId(tx, entryId);
    if (existing.refundOfId) await checkRefundLimit(tx, workspaceId, existing.refundOfId, { amount, currency: input.currency, date: input.date }, entryId);
    if (documentId) {
      // A payment arriving now waits, and this edit sees any that got there first.
      const document = await lockDocument(tx, workspaceId, documentId);
      const paid = toUnits(document.amount) - (await outstanding(tx, documentId, document.kind));
      if (paid > 0n) {
        if (input.settled || document.kind !== documentKind || document.currency !== input.currency) {
          throw new FinanceError("Payments are recorded against this item. Delete them first to change its type or currency.");
        }
        if (amount < paid) {
          throw new FinanceError(`${currentFormat().money(paid, document.currency)} is already paid, so the amount cannot be lower.`);
        }
        // The other half of the settle-date rule: the item can't move past its first payment.
        const firstPayment = await firstPaymentDate(tx, documentId, entryId);
        if (firstPayment && input.date > firstPayment) {
          throw new FinanceError(
            document.kind === "payable"
              ? `A payment on ${currentFormat().date(firstPayment)} is recorded against this bill, so the bill can’t be dated after that.`
              : `Money received on ${currentFormat().date(firstPayment)} is recorded against this invoice, so the invoice can’t be dated after that.`,
          );
        }
      }
    }
  }

  const refundOfId = refund && !entryId ? input.refundOfId || undefined : undefined;
  if (refundOfId) await checkRefundLimit(tx, workspaceId, refundOfId, { amount, currency: input.currency, date: input.date });

  if (!input.settled) {
    const documentValues = {
      kind: documentKind,
      counterparty: input.counterparty || input.description,
      description: input.description,
      reference: input.reference || null,
      issueDate: input.date,
      dueDate: input.dueDate || null,
      currency: input.currency,
      amount: fromUnits(amount),
    };
    if (documentId) {
      await tx.update(financeDocument).set(documentValues).where(eq(financeDocument.id, documentId));
    } else {
      [{ id: documentId }] = await tx
        .insert(financeDocument)
        .values({ workspaceId, ...documentValues })
        .returning({ id: financeDocument.id });
    }
  }

  const currency = input.currency;
  const accountAmount = units(input.accountAmount, account?.currency ?? undefined);
  const build = input.type === "income" ? buildIncome : buildExpense;
  const entryDraft = draft(() =>
    refund
      ? buildRefund({ currency, lines, account: account!, accountAmount })
      : input.settled
        ? build({ currency, lines, settled: true, account: account!, accountAmount })
        : build({ currency, lines, settled: false, openItems: openItems!, documentId }),
  );

  const categoryBefore = entryId && !refund ? await soleExpenseCategory(tx, entryId) : undefined;
  const id = await writeEntry(tx, workspaceId, { ...input, recurring, refundOfId }, entryDraft, entryId);
  if (categoryBefore) {
    const categoryAfter = await soleExpenseCategory(tx, id);
    if (categoryAfter) await moveRefunds(tx, workspaceId, id, categoryBefore, categoryAfter);
  }
  // Refunds recorded for it must still make sense.
  if (entryId && !refund) await checkRefundsStillFit(tx, workspaceId, id);
  // Now paid in full on the spot: the old document lost its postings and can go.
  if (input.settled && documentId) await tx.delete(financeDocument).where(eq(financeDocument.id, documentId));
  await attachFiles(tx, workspaceId, id, input.fileIds);
  return id;
}

export async function writeTransfer(tx: Tx, workspaceId: string, input: z.output<typeof transferSchema>, entryId?: string) {
  if (entryId) {
    const existing = await loadEntry(tx, workspaceId, entryId);
    if (existing.kind !== "transfer") throw new FinanceError("This transaction is not a transfer.");
  }
  const keep = entryId ? await accountsOf(tx, [entryId]) : [];
  const from = await loadAccount(tx, workspaceId, input.fromAccountId, { keep });
  const to = await loadAccount(tx, workspaceId, input.toAccountId, { keep });
  const entryDraft = draft(() =>
    buildTransfer({ from, to, amount: units(input.amount, from.currency ?? undefined)!, toAmount: units(input.toAmount, to.currency ?? undefined) }),
  );
  const id = await writeEntry(tx, workspaceId, input, entryDraft, entryId);
  await attachFiles(tx, workspaceId, id, input.fileIds);
  return id;
}
