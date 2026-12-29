import "server-only";

import { and, asc, eq, getTableColumns, getTableName, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";

import {
  financeAccount,
  financeAttachment,
  financeAuditChange,
  financeAuditEvent,
  financeBudget,
  financeDocument,
  financeEntry,
  financeEntryTag,
  financeFile,
  financeGoal,
  financePayee,
  financePosting,
  financeRate,
  financeReconciliation,
  financeRecurring,
  financeRule,
  financeTag,
} from "@/db/schema";
import { auditActions, canRestore, netChanges, type AuditChange } from "@/lib/audit";
import { ownWebsite } from "@/lib/payees";
import { nextOccurrence } from "@/lib/recurring";
import { change, derived, nameChange } from "@/server/audit";

import { FinanceError, isUniqueViolation, type Tx } from "./core";
import { lockDocument, outstanding } from "./documents";
import { checkRefundsStillFit } from "./refunds";
import { refuseSameRule } from "./rules";
import { syncOpenings } from "./write-entry";

/** What can come back, in the order it is written: nothing points at something that isn't there yet. */
const tables = {
  finance_account: financeAccount,
  finance_tag: financeTag,
  finance_recurring: financeRecurring,
  finance_document: financeDocument,
  finance_entry: financeEntry,
  finance_posting: financePosting,
  finance_entry_tag: financeEntryTag,
  finance_attachment: financeAttachment,
  finance_reconciliation: financeReconciliation,
  finance_payee: financePayee,
  finance_rate: financeRate,
  finance_budget: financeBudget,
  finance_goal: financeGoal,
  finance_rule: financeRule,
};
type Name = keyof typeof tables;
type Row<N extends Name> = (typeof tables)[N]["$inferInsert"];

/** A logged row as the database takes it: column names to fields, and text back to dates and numbers. */
function toRow(table: PgTable, record: Record<string, unknown>, workspaceId: string) {
  const row: Record<string, unknown> = {};
  for (const [field, column] of Object.entries(getTableColumns(table))) {
    const value = record[column.name];
    if (field === "workspaceId") row[field] = workspaceId;
    else if (value === undefined) continue;
    else if (value !== null && column.dataType === "date") row[field] = new Date(value as string);
    else if (value !== null && column.dataType === "number") row[field] = Number(value);
    else row[field] = value;
  }
  return row;
}

/** What the event deleted itself, by table. What the app worked out from it, it works out again. */
function deletedRows(changes: AuditChange[], workspaceId: string) {
  const entries = new Set(changes.filter((change) => change.table === "finance_entry" && !change.after && !change.derived).map((change) => change.rowId));
  const gone = changes.filter((change) => change.before && !change.after && (!change.derived || entries.has(change.itemId)));
  return <N extends Name>(name: N) => gone.filter((change) => change.table === name).map((change) => toRow(tables[name], change.before!, workspaceId) as Row<N>);
}

/**
 * Puts back what one event deleted: all of it or nothing, under the ids it had, so its history goes
 * on. Everything it depends on is checked against how the books are now. Returns what could not
 * come back with it, to tell the person.
 */
export async function restoreDeleted(workspaceId: string, eventId: number) {
  let failed = "This could not be restored.";
  try {
    return await change("restore", async (tx) => {
      // Locked, so two people can't restore it at once.
      const [event] = await tx
        .select()
        .from(financeAuditEvent)
        .where(and(eq(financeAuditEvent.id, eventId), eq(financeAuditEvent.workspaceId, workspaceId)))
        .for("update");
      if (!event || !canRestore(event.action)) throw new FinanceError("There is nothing to restore here.");
      const [again] = await tx
        .select({ id: financeAuditEvent.id })
        .from(financeAuditEvent)
        .where(and(eq(financeAuditEvent.workspaceId, workspaceId), eq(financeAuditEvent.action, "restore"), sql`${financeAuditEvent.detail}->>'event' = ${String(eventId)}`));
      if (again) throw new FinanceError("This was already restored.");

      const changes = netChanges(
        await tx.select().from(financeAuditChange).where(eq(financeAuditChange.eventId, eventId)).orderBy(asc(financeAuditChange.id)),
      );
      const rows = deletedRows(changes, workspaceId);
      const name = changes.find((change) => change.before && !change.after)?.label;
      failed = `There is something else called “${name}” now. Rename or delete that first.`;
      await nameChange(tx, "restore", { event: eventId, what: auditActions[event.action].label });

      const left = new Set<string>();
      if (event.action === "reconciliation.delete") failed = "That account was reconciled again for the same day.";
      if (event.action === "rate.delete") failed = "There is another rate for that day now.";

      const accounts = rows("finance_account");
      await refuseBack(tx, financeAccount, accounts);
      await insert(tx, financeAccount, accounts);
      const tags = rows("finance_tag");
      await refuseBack(tx, financeTag, tags);
      await insert(tx, financeTag, tags);
      await restoreRecurring(tx, workspaceId, rows("finance_recurring"));
      await restoreEntries(tx, workspaceId, rows, changes, left);
      await restoreTagsAndFiles(tx, workspaceId, rows, left);

      const reconciliations = rows("finance_reconciliation");
      await requireAccounts(tx, workspaceId, reconciliations.map((row) => row.accountId), "account");
      await insert(tx, financeReconciliation, reconciliations);
      await insert(tx, financeRate, rows("finance_rate"));
      const has = await present(tx, workspaceId, financeAccount, rows("finance_payee").flatMap((row) => [row.categoryId, row.accountId]));
      await insert(tx, financePayee, rows("finance_payee").map((row) => ({ ...ownWebsite(row), categoryId: has(row.categoryId), accountId: has(row.accountId) })));
      await restoreGoals(tx, workspaceId, rows("finance_goal"));
      await restoreAmounts(tx, workspaceId, eventId, rows, left);
      await relink(tx, workspaceId, changes);
      return { left: [...left] };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new FinanceError(failed);
    throw error;
  }
}

async function insert<T extends PgTable>(tx: Tx, table: T, rows: T["$inferInsert"][]) {
  // In batches: one statement takes at most 65535 values.
  for (let i = 0; i < rows.length; i += 500) await tx.insert(table).values(rows.slice(i, i + 500));
}

type Owned = typeof financeAccount | typeof financeTag | typeof financeRecurring | typeof financeEntry | typeof financeFile | typeof financeGoal;

/** Which of these ids there still are: gives an id back, or null when what it pointed at is gone. */
async function present(tx: Tx, workspaceId: string, table: Owned, ids: (string | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((id) => typeof id === "string"))];
  const found = wanted.length
    ? await tx.select({ id: table.id }).from(table).where(and(eq(table.workspaceId, workspaceId), inArray(table.id, wanted)))
    : [];
  const there = new Set(found.map((row) => row.id));
  return (id: string | null | undefined) => (id && there.has(id) ? id : null);
}

/** Accounts it can't do without. One deleted since is named, as it has to come back first. */
async function requireAccounts(tx: Tx, workspaceId: string, ids: string[], what: string) {
  const has = await present(tx, workspaceId, financeAccount, ids);
  const gone = ids.find((id) => !has(id));
  if (!gone) return;
  const [known] = await tx
    .select({ name: sql<string | null>`${financeAuditChange.before}->>'name'` })
    .from(financeAuditChange)
    .where(and(eq(financeAuditChange.rowId, gone), isNull(financeAuditChange.after)));
  throw new FinanceError(`The ${what} ${known?.name ? `“${known.name}” ` : ""}it was on is deleted too. Restore that first.`);
}

/** A backup restored since may have brought it back already. */
async function refuseBack(tx: Tx, table: Exclude<Owned, typeof financeFile>, rows: { id?: string }[]) {
  if (rows.length === 0) return;
  const [there] = await tx.select({ id: table.id }).from(table).where(inArray(table.id, rows.map((row) => row.id!))).limit(1);
  if (there) throw new FinanceError("This is already back.");
}

async function restoreRecurring(tx: Tx, workspaceId: string, rows: Row<"finance_recurring">[]) {
  await refuseBack(tx, financeRecurring, rows);
  await requireAccounts(tx, workspaceId, rows.flatMap((row) => [row.categoryId, ...(row.splits ?? []).map((line) => line.categoryId)]), "category");
  const has = await present(tx, workspaceId, financeAccount, rows.map((row) => row.accountId));
  await insert(tx, financeRecurring, rows.map((row) => ({ ...row, accountId: has(row.accountId) })));
}

type Rows = ReturnType<typeof deletedRows>;

async function restoreEntries(tx: Tx, workspaceId: string, rows: Rows, changes: AuditChange[], left: Set<string>) {
  const entries = rows("finance_entry");
  if (entries.length === 0) return;
  await refuseBack(tx, financeEntry, entries);
  const ids = new Set(entries.map((entry) => entry.id!));
  const postings = rows("finance_posting").filter((posting) => ids.has(posting.entryId));
  const documents = rows("finance_document");
  await requireAccounts(tx, workspaceId, postings.map((posting) => posting.accountId), "account or category");

  // Payments of a bill that itself is still there: it is locked, and has to have room for them.
  const own = new Set(documents.map((document) => document.id));
  const paid = [...new Set(postings.flatMap((posting) => (posting.documentId && !own.has(posting.documentId) ? [posting.documentId] : [])))];
  const bills = [];
  for (const id of paid) {
    const [there] = await tx.select({ id: financeDocument.id }).from(financeDocument).where(and(eq(financeDocument.id, id), eq(financeDocument.workspaceId, workspaceId)));
    if (!there) throw new FinanceError("The bill or invoice it paid is deleted too. Restore that first.");
    bills.push(await lockDocument(tx, workspaceId, id));
  }

  await restoreStatedBalances(tx, workspaceId, changes, entries);
  const hasRecurring = await present(tx, workspaceId, financeRecurring, entries.map((entry) => entry.recurringId));
  const hasEntry = await present(tx, workspaceId, financeEntry, entries.flatMap((entry) => [entry.refundOfId, entry.feeOfId]));
  const there = (id: string | null | undefined) => Boolean(id && (hasEntry(id) || ids.has(id)));
  const refunds = entries.filter((entry) => there(entry.refundOfId));
  await insert(tx, financeDocument, documents);
  await insert(tx, financeEntry, entries.map((entry) => ({ ...entry, recurringId: hasRecurring(entry.recurringId), refundOfId: null, feeOfId: null })));
  // Linked once every entry they can point at is there.
  for (const refund of refunds) await tx.update(financeEntry).set({ refundOfId: refund.refundOfId }).where(eq(financeEntry.id, refund.id!));
  for (const fee of entries.filter((entry) => there(entry.feeOfId))) await tx.update(financeEntry).set({ feeOfId: fee.feeOfId }).where(eq(financeEntry.id, fee.id!));
  await insert(tx, financePosting, postings);

  for (const bill of bills) {
    const mine = postings.filter((posting) => posting.documentId === bill.id);
    const dates = entries.filter((entry) => mine.some((posting) => posting.entryId === entry.id)).map((entry) => entry.date);
    if (mine.some((posting) => posting.currency !== bill.currency) || dates.some((date) => date < bill.issueDate)) {
      throw new FinanceError("The bill or invoice was changed since, so this payment no longer fits it.");
    }
    if ((await outstanding(tx, bill.id, bill.kind)) < 0n) throw new FinanceError("The bill or invoice was paid again since, so this payment no longer fits it.");
  }
  for (const original of new Set(refunds.map((refund) => refund.refundOfId!))) {
    await checkRefundsStillFit(tx, workspaceId, original).catch((error) => {
      if (!(error instanceof FinanceError)) throw error;
      throw new FinanceError("The expense was changed or refunded again since, so this refund no longer fits it.");
    });
  }

  for (const entry of entries) {
    const recurringId = hasRecurring(entry.recurringId);
    if (recurringId && entry.occurrence) await recordedAgain(tx, entry.id!, recurringId, entry.occurrence);
    else if (entry.recurringId && !recurringId) left.add("the recurring item it was recorded for, which is deleted");
  }
  await syncOpenings(tx, workspaceId, postings.map((posting) => posting.accountId));
}

/** An occurrence that is back was recorded, so the recurring item waits for the one after it. */
async function recordedAgain(tx: Tx, entryId: string, recurringId: string, occurrence: string) {
  const [other] = await tx
    .select({ id: financeEntry.id })
    .from(financeEntry)
    .where(and(eq(financeEntry.recurringId, recurringId), eq(financeEntry.occurrence, occurrence), ne(financeEntry.id, entryId)))
    .limit(1);
  if (other) throw new FinanceError("This one was recorded again since. Delete that one first.");
  const [recurring] = await tx.select().from(financeRecurring).where(eq(financeRecurring.id, recurringId)).for("update");
  if (recurring.nextDate !== occurrence) return;
  await derived(tx, () =>
    tx
      .update(financeRecurring)
      .set({ nextDate: nextOccurrence(occurrence, recurring.frequency, recurring.anchorDay) })
      .where(eq(financeRecurring.id, recurringId)),
  );
}

/** An opening balance comes back with the statement it was made from, unless there is a new one. */
async function restoreStatedBalances(tx: Tx, workspaceId: string, changes: AuditChange[], entries: Row<"finance_entry">[]) {
  if (!entries.some((entry) => entry.kind === "opening")) return;
  for (const { table, rowId, before, after } of changes) {
    if (table !== "finance_account" || !before || !after || before.stated_balance === after.stated_balance) continue;
    const [account] = await tx.select().from(financeAccount).where(and(eq(financeAccount.id, rowId), eq(financeAccount.workspaceId, workspaceId))).for("update");
    if (account && account.statedBalance !== null) throw new FinanceError(`${account.name} has another opening balance now. Delete that first.`);
    const { statedBalance, balanceDate } = toRow(financeAccount, before, workspaceId) as Row<"finance_account">;
    await tx.update(financeAccount).set({ statedBalance, balanceDate }).where(eq(financeAccount.id, rowId));
  }
}

/** The tags and files of what came back, or of what is still there when only those were deleted. */
async function restoreTagsAndFiles(tx: Tx, workspaceId: string, rows: Rows, left: Set<string>) {
  const [entryTags, attachments] = [rows("finance_entry_tag"), rows("finance_attachment")];
  const hasEntry = await present(tx, workspaceId, financeEntry, [...entryTags, ...attachments].map((row) => row.entryId));
  const hasTag = await present(tx, workspaceId, financeTag, entryTags.map((row) => row.tagId));
  const hasFile = await present(tx, workspaceId, financeFile, attachments.map((row) => row.fileId));
  if (entryTags.some((row) => !hasTag(row.tagId))) left.add("a tag, which is deleted");
  const files = attachments.filter((row) => hasEntry(row.entryId));
  const kept = files.filter((row) => hasFile(row.fileId));
  if (kept.length < files.length) left.add(files.length - kept.length === 1 ? "a file, which was kept for 30 days" : `${files.length - kept.length} files, which were kept for 30 days`);
  if (attachments.length > 0 && files.length === 0) throw new FinanceError("The transaction it was on is deleted too. Restore that first.");
  // The file was all there was to bring back.
  if (files.length > 0 && kept.length === 0 && rows("finance_entry").length === 0) throw new FinanceError("The file is gone: files are kept for 30 days.");
  const there = entryTags.filter((row) => hasEntry(row.entryId) && hasTag(row.tagId));
  for (let i = 0; i < there.length; i += 500) await tx.insert(financeEntryTag).values(there.slice(i, i + 500)).onConflictDoNothing();
  if (kept.length === 0) return;
  await tx.update(financeFile).set({ deletedAt: null }).where(and(eq(financeFile.workspaceId, workspaceId), inArray(financeFile.id, kept.map((row) => row.fileId))));
  await tx.insert(financeAttachment).values(kept).onConflictDoNothing();
}

async function restoreGoals(tx: Tx, workspaceId: string, goals: Row<"finance_goal">[]) {
  await refuseBack(tx, financeGoal, goals);
  const has = await present(tx, workspaceId, financeAccount, goals.map((goal) => goal.accountId));
  for (const goal of goals) {
    const accountId = has(goal.accountId);
    if (accountId) {
      const [other] = await tx.select({ name: financeGoal.name }).from(financeGoal).where(eq(financeGoal.accountId, accountId)).limit(1);
      if (other) throw new FinanceError(`“${other.name}” follows the same account now. Change that goal first.`);
      const [account] = await tx.select({ name: financeAccount.name, type: financeAccount.type }).from(financeAccount).where(eq(financeAccount.id, accountId));
      if (account.type !== "asset") throw new FinanceError(`${account.name} is a card or loan now, which a goal can’t follow.`);
    }
    await tx.insert(financeGoal).values({ ...goal, accountId });
  }
}

/** Budgets and rule amounts are in the base currency, so they only fit while that is the same one. */
async function restoreAmounts(tx: Tx, workspaceId: string, eventId: number, rows: Rows, left: Set<string>) {
  const [budgets, rules] = [rows("finance_budget"), rows("finance_rule")];
  if (budgets.length + rules.length === 0) return;
  const [moved] = await tx
    .select({ id: financeAuditEvent.id })
    .from(financeAuditEvent)
    .where(and(eq(financeAuditEvent.workspaceId, workspaceId), gt(financeAuditEvent.id, eventId), baseCurrencyChanged()))
    .limit(1);
  if (moved && budgets.length > 0) left.add("its budgets, which were in your earlier base currency");
  else await insert(tx, financeBudget, budgets);

  const hasAccount = await present(tx, workspaceId, financeAccount, rules.map((rule) => rule.categoryId));
  const hasTag = await present(tx, workspaceId, financeTag, rules.map((rule) => rule.tagId));
  for (const rule of rules) {
    if (moved && rule.amountOver) throw new FinanceError("This rule’s amount is in your earlier base currency. Add the rule again.");
    const values = { ...rule, categoryId: hasAccount(rule.categoryId), tagId: hasTag(rule.tagId) };
    if (!values.categoryId && !values.tagId && !values.payee) throw new FinanceError("The category or tag this rule filled in is deleted too. Restore that first.");
    await refuseSameRule(tx, workspaceId, { ...values, amountOver: values.amountOver ?? null, payee: values.payee ?? null });
    await tx.insert(financeRule).values(values);
  }
}

/** Events that gave the books another base currency. */
const baseCurrencyChanged = () =>
  sql`exists (select 1 from ${financeAuditChange} c where c.event_id = ${financeAuditEvent.id} and c.table_name in ('finance_workspace', 'finance_settings')
    and c.before->>'base_currency' <> c.after->>'base_currency')`;

/** What pointed at it and was let go when it was deleted, unless it was given something else since. */
async function relink(tx: Tx, workspaceId: string, changes: AuditChange[]) {
  const back = new Set(changes.filter((change) => change.before && !change.after).map((change) => change.rowId));
  const refunded = new Set<string>();
  await derived(tx, async () => {
    for (const [table, column] of [
      [financeRule, financeRule.categoryId],
      [financeRule, financeRule.tagId],
      [financePayee, financePayee.categoryId],
      [financePayee, financePayee.accountId],
      [financeGoal, financeGoal.accountId],
      [financeEntry, financeEntry.recurringId],
      [financeEntry, financeEntry.refundOfId],
    ] as const) {
      for (const { table: name, rowId, before, after } of changes) {
        const to = before?.[column.name];
        if (name !== getTableName(table) || !after || after[column.name] !== null || !back.has(String(to))) continue;
        // A goal with an amount filled in by hand since is no longer waiting for its account.
        const waiting = table === financeGoal ? sql` and ${financeGoal.savedAmount} = 0` : sql``;
        await tx.execute(sql`update ${table} set ${sql.identifier(column.name)} = ${to}
          where ${table.id} = ${rowId} and ${table.workspaceId} = ${workspaceId} and ${column} is null${waiting}`);
        if (column === financeEntry.refundOfId) refunded.add(String(to));
      }
    }
  });
  for (const original of refunded) {
    await checkRefundsStillFit(tx, workspaceId, original).catch((error) => {
      if (!(error instanceof FinanceError)) throw error;
      throw new FinanceError("A refund of it was changed since and no longer fits. Delete that refund first.");
    });
  }
}
