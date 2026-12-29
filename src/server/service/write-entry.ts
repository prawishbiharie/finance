import "server-only";

import { and, eq, inArray, notInArray } from "drizzle-orm";

import { financeAccount, financeAttachment, financeEntry, financeEntryTag, financePosting, financeTag } from "@/db/schema/ledger";
import { buildOpeningBalance, type EntryDraft } from "@/lib/ledger";
import { fromUnits, toUnits } from "@/lib/money";
import { coveredByBalance, includedByDefault, openingFor } from "@/lib/opening";
import { derived } from "@/server/audit";
import { ownedFileIds } from "@/server/files";

import { draft, systemAccount, type Tx } from "./core";

type EntryFields = {
  date: string;
  description: string;
  counterparty?: string | null;
  notes?: string | null;
  /** Set when recording an occurrence of a recurring item; left as it is on edit. */
  recurring?: { id: string; occurrence: string };
  /** Set when a new refund is recorded from its expense; left as it is on edit. */
  refundOfId?: string;
  /** Set when a card's fee is recorded with the payment it came on top of; left as it is on edit. */
  feeOfId?: string;
  /** Replaces the entry's tags when given; left as they are when not. */
  tagIds?: string[];
  /** Part of an account's stated balance, if it is dated on or before it. Left out, the day decides. */
  inOpening?: boolean;
};

/** Inserts or replaces an entry's postings. Existing attachments are kept on edit. */
export async function writeEntry(tx: Tx, workspaceId: string, fields: EntryFields, entryDraft: EntryDraft, entryId?: string) {
  const values = {
    kind: entryDraft.kind,
    currency: entryDraft.currency,
    date: fields.date,
    description: fields.description,
    counterparty: fields.counterparty || null,
    notes: fields.notes || null,
    ...(fields.recurring ? { recurringId: fields.recurring.id, occurrence: fields.recurring.occurrence } : {}),
    ...(fields.refundOfId ? { refundOfId: fields.refundOfId } : {}),
    ...(fields.feeOfId ? { feeOfId: fields.feeOfId } : {}),
    inOpening: false,
  };
  const opening = entryDraft.kind === "opening";
  // Both the accounts it was on and those it is on now may need a new opening balance.
  const touched = entryId ? await accountsOf(tx, [entryId]) : [];
  touched.push(...entryDraft.postings.map((posting) => posting.accountId));
  if (!opening) {
    const accounts = await tx
      .select({ id: financeAccount.id, balanceDate: financeAccount.balanceDate })
      .from(financeAccount)
      .where(inArray(financeAccount.id, entryDraft.postings.map((posting) => posting.accountId)));
    values.inOpening = coveredByBalance(accounts, fields.date).length > 0 && (fields.inOpening ?? includedByDefault(accounts, fields.date));
  }

  const lines = entryDraft.postings.map((posting) => ({
    accountId: posting.accountId,
    amount: fromUnits(posting.amount),
    currency: posting.currency,
    weight: fromUnits(posting.weight),
    documentId: posting.documentId ?? null,
  }));
  let id = entryId;
  let same = false;
  if (id) {
    await tx.update(financeEntry).set(values).where(eq(financeEntry.id, id));
    // The same lines stay, so the audit log only has what really changed.
    const key = ({ accountId, amount, currency, weight, documentId }: (typeof lines)[number]) => [accountId, amount, currency, weight, documentId].join();
    const before = await tx.select().from(financePosting).where(eq(financePosting.entryId, id));
    same = before.map(key).sort().join("|") === lines.map(key).sort().join("|");
    if (!same) await tx.delete(financePosting).where(eq(financePosting.entryId, id));
  } else {
    [{ id }] = await tx.insert(financeEntry).values({ workspaceId, ...values }).returning({ id: financeEntry.id });
  }
  if (!same) await tx.insert(financePosting).values(lines.map((line) => ({ entryId: id!, workspaceId, ...line })));
  if (fields.tagIds) await setEntryTags(tx, workspaceId, id!, fields.tagIds);
  if (!opening) await syncOpenings(tx, workspaceId, touched);
  return id!;
}

export async function accountsOf(tx: Tx, entryIds: string[]) {
  const rows = await tx
    .selectDistinct({ accountId: financePosting.accountId })
    .from(financePosting)
    .where(inArray(financePosting.entryId, entryIds));
  return rows.map((row) => row.accountId);
}

/**
 * Brings each account's opening entry in line with its stated balance. Every change to a
 * transaction ends here, so one dated before the statement can't move today's balance.
 */
export const syncOpenings = (tx: Tx, workspaceId: string, accountIds: string[]) => derived(tx, () => writeOpenings(tx, workspaceId, accountIds));

async function writeOpenings(tx: Tx, workspaceId: string, accountIds: string[]) {
  // In one order, so two changes to the same accounts can't wait for each other.
  for (const accountId of [...new Set(accountIds)].sort()) {
    // Locked: of two changes at once, the second has to count what the first one added.
    const [account] = await tx
      .select()
      .from(financeAccount)
      .where(and(eq(financeAccount.id, accountId), eq(financeAccount.workspaceId, workspaceId)))
      .for("no key update");
    if (!account?.balanceDate || account.statedBalance === null) continue;

    const lines = await tx
      .select({ entryId: financeEntry.id, kind: financeEntry.kind, date: financeEntry.date, description: financeEntry.description, inOpening: financeEntry.inOpening, amount: financePosting.amount })
      .from(financePosting)
      .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
      .where(eq(financePosting.accountId, account.id));
    const existing = lines.find((line) => line.kind === "opening");
    const covered = lines.filter((line) => line.inOpening && line.date <= account.balanceDate!);
    const { amount, date } = openingFor(
      toUnits(account.statedBalance),
      account.balanceDate,
      covered.map((line) => ({ date: line.date, amount: toUnits(line.amount) })),
    );

    // The history explains the whole balance: nothing is left to open with.
    if (amount === 0n) {
      if (existing) await tx.delete(financeEntry).where(eq(financeEntry.id, existing.entryId));
      continue;
    }
    const description = `Opening balance: ${account.name}`;
    if (existing && toUnits(existing.amount) === amount && existing.date === date && existing.description === description) continue;
    const equity = await systemAccount(tx, workspaceId, "equity");
    // `buildOpeningBalance` takes a debt as a positive balance.
    const balance = account.type === "liability" ? -amount : amount;
    const entryDraft = draft(() => buildOpeningBalance({ account, equity, balance }));
    await writeEntry(tx, workspaceId, { date, description }, entryDraft, existing?.entryId);
  }
}

/** Replaces an entry's tags with the given ones (the user's own; others are ignored). */
async function setEntryTags(tx: Tx, workspaceId: string, entryId: string, tagIds: string[]) {
  await tx.delete(financeEntryTag).where(and(eq(financeEntryTag.entryId, entryId), notInArray(financeEntryTag.tagId, tagIds)));
  if (tagIds.length === 0) return;
  const owned = await tx
    .select({ id: financeTag.id })
    .from(financeTag)
    .where(and(eq(financeTag.workspaceId, workspaceId), inArray(financeTag.id, tagIds)));
  if (owned.length === 0) return;
  await tx.insert(financeEntryTag).values(owned.map((tag) => ({ entryId, tagId: tag.id }))).onConflictDoNothing();
}

export async function attachFiles(tx: Tx, workspaceId: string, entryId: string, fileIds: string[]) {
  const owned = await ownedFileIds(workspaceId, fileIds, tx);
  if (owned.length === 0) return;
  await tx
    .insert(financeAttachment)
    .values(owned.map((fileId) => ({ entryId, fileId })))
    .onConflictDoNothing();
}
