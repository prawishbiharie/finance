import "server-only";

import { and, eq, inArray } from "drizzle-orm";
import type { z } from "zod";

import { financeAccount, financeDocument, financeEntry, financeEntryTag, financePosting, financeTag } from "@/db/schema/ledger";
import type { applyRuleSchema, bulkCategorySchema, bulkDeleteSchema, bulkTagSchema } from "@/lib/schemas";
import { change, nameChange } from "@/server/audit";
import { ruleAmounts, ruleChanges } from "@/server/rules";

import { FinanceError, loadAccount, type Tx } from "./core";
import { createdDocumentId } from "./documents";
import { moveRefunds } from "./refunds";
import { removeEntry } from "./remove-entry";

/** The selected transactions that are this workspace's, locked until the change is saved. */
async function selectedEntries(tx: Tx, workspaceId: string, ids: string[]) {
  return tx
    .select({ id: financeEntry.id, kind: financeEntry.kind })
    .from(financeEntry)
    .where(and(eq(financeEntry.workspaceId, workspaceId), inArray(financeEntry.id, ids)))
    .for("update");
}

/**
 * Moves the selected transactions to one category. Only a category line changes, so no balance
 * of an account moves. Splits, transfers, payments and the other side (income for an expense
 * category) are left as they are and counted as skipped.
 */
export async function bulkSetCategory(workspaceId: string, input: z.output<typeof bulkCategorySchema>) {
  return change("transaction.category", async (tx) => {
    const category = await loadAccount(tx, workspaceId, input.categoryId);
    if (category.kind !== "expense" && category.kind !== "income") throw new FinanceError("Choose a category.");
    const entries = await selectedEntries(tx, workspaceId, input.ids);
    const lines = entries.length
      ? await tx
          .select({ id: financePosting.id, entryId: financePosting.entryId, accountId: financePosting.accountId })
          .from(financePosting)
          .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
          .where(and(inArray(financePosting.entryId, entries.map((entry) => entry.id)), eq(financeAccount.kind, category.kind)))
      : [];
    const single = entries.flatMap((entry) => {
      const own = lines.filter((line) => line.entryId === entry.id);
      return own.length === 1 ? [own[0]] : [];
    });
    if (single.length) {
      await tx.update(financePosting).set({ accountId: category.id }).where(inArray(financePosting.id, single.map((line) => line.id)));
    }
    if (category.kind === "expense") {
      for (const line of single) await moveRefunds(tx, workspaceId, line.entryId, line.accountId, category.id);
    }
    return { changed: single.length, skipped: input.ids.length - single.length };
  });
}

/** Adds a tag to the selected transactions, or takes it off them. */
export async function bulkTag(workspaceId: string, input: z.output<typeof bulkTagSchema>) {
  return change(input.remove ? "transaction.untag" : "transaction.tag", async (tx) => {
    const [tag] = await tx
      .select({ id: financeTag.id })
      .from(financeTag)
      .where(and(eq(financeTag.id, input.tagId), eq(financeTag.workspaceId, workspaceId)));
    if (!tag) throw new FinanceError("That tag does not exist.");
    const ids = (await selectedEntries(tx, workspaceId, input.ids)).map((entry) => entry.id);
    if (ids.length === 0) return { changed: 0, skipped: input.ids.length };
    const changed = input.remove
      ? await tx
          .delete(financeEntryTag)
          .where(and(eq(financeEntryTag.tagId, tag.id), inArray(financeEntryTag.entryId, ids)))
          .returning({ entryId: financeEntryTag.entryId })
      : await tx
          .insert(financeEntryTag)
          .values(ids.map((entryId) => ({ entryId, tagId: tag.id })))
          .onConflictDoNothing()
          .returning({ entryId: financeEntryTag.entryId });
    return { changed: changed.length, skipped: input.ids.length - changed.length };
  });
}

/** Deletes the selected transactions, all or none, each as deleting it alone would. */
export async function bulkDelete(workspaceId: string, input: z.output<typeof bulkDeleteSchema>) {
  return change("transaction.delete", async (tx) => {
    const entries = await selectedEntries(tx, workspaceId, input.ids);
    // Opening balances first: withdrawn, they are not rewritten while the rest goes.
    entries.sort((a, b) => Number(b.kind === "opening") - Number(a.kind === "opening"));
    let changed = 0;
    for (const { id } of entries) {
      // Deleting a bill takes its payments, which may be selected too.
      const [still] = await tx.select({ id: financeEntry.id }).from(financeEntry).where(eq(financeEntry.id, id));
      if (still) await removeEntry(tx, workspaceId, id);
      changed++;
    }
    return { changed, skipped: input.ids.length - changed };
  });
}

/** Applies one rule to the chosen past transactions, as far as it still matches them. */
export async function applyRuleToPast(workspaceId: string, input: z.output<typeof applyRuleSchema>) {
  const inBase = await ruleAmounts(workspaceId);
  return change("rule.apply", async (tx) => {
    await selectedEntries(tx, workspaceId, input.ids);
    const preview = await ruleChanges(tx, workspaceId, input.ruleId, inBase);
    if (!preview) throw new FinanceError("That rule does not exist.");
    await nameChange(tx, "rule.apply", { what: preview.rule.match });
    const chosen = new Set(input.ids);
    const changes = preview.changes.filter((change) => chosen.has(change.entryId));
    for (const change of changes) {
      if (change.category) {
        const { postingId, fromId, toId } = change.category;
        await tx.update(financePosting).set({ accountId: toId }).where(eq(financePosting.id, postingId));
        if (preview.rule.type === "expense") await moveRefunds(tx, workspaceId, change.entryId, fromId, toId);
      }
      if (change.payee) {
        await tx.update(financeEntry).set({ counterparty: change.payee }).where(eq(financeEntry.id, change.entryId));
        // A bill or invoice carries the name too.
        const documentId = await createdDocumentId(tx, change.entryId);
        if (documentId) {
          await tx.update(financeDocument).set({ counterparty: change.payee }).where(eq(financeDocument.id, documentId));
        }
      }
      if (change.tag) {
        await tx.insert(financeEntryTag).values({ entryId: change.entryId, tagId: change.tag.id }).onConflictDoNothing();
      }
    }
    return { changed: changes.length, skipped: input.ids.length - changes.length };
  });
}
