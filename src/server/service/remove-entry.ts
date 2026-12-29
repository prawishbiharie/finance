import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { financeAccount, financeAttachment, financeDocument, financeEntry, financePosting, financeRecurring } from "@/db/schema/ledger";
import { nextOccurrence } from "@/lib/recurring";
import { derived } from "@/server/audit";
import { putAwayFiles } from "@/server/files";

import { loadEntry, type Tx } from "./core";
import { createdDocumentId } from "./documents";
import { accountsOf, syncOpenings } from "./write-entry";

/**
 * Deletes a transaction. Deleting the entry that created a payable/receivable deletes the
 * whole item, including its payments. A card's fee goes with the payment it came on top of.
 * Attached files are put away for a while. The last one recorded for a recurring item is due again.
 */
export async function removeEntry(tx: Tx, workspaceId: string, entryId: string): Promise<void> {
  const entry = await loadEntry(tx, workspaceId, entryId);
  let entryIds = [entryId];
  const documentId = await createdDocumentId(tx, entryId);
  if (documentId) {
    const linked = await tx
      .selectDistinct({ entryId: financePosting.entryId })
      .from(financePosting)
      .where(eq(financePosting.documentId, documentId));
    entryIds = linked.map((row) => row.entryId);
  }
  const fees = await tx
    .select({ id: financeEntry.id })
    .from(financeEntry)
    .where(and(eq(financeEntry.workspaceId, workspaceId), inArray(financeEntry.feeOfId, entryIds)));
  for (const fee of fees) await removeEntry(tx, workspaceId, fee.id);
  const files = await tx
    .select({ fileId: financeAttachment.fileId })
    .from(financeAttachment)
    .where(inArray(financeAttachment.entryId, entryIds));
  if (entry.recurringId && entry.occurrence) {
    const [recurring] = await tx.select().from(financeRecurring).where(eq(financeRecurring.id, entry.recurringId)).for("update");
    if (recurring && nextOccurrence(entry.occurrence, recurring.frequency, recurring.anchorDay) === recurring.nextDate) {
      const { occurrence } = entry;
      await derived(tx, () => tx.update(financeRecurring).set({ nextDate: occurrence }).where(eq(financeRecurring.id, recurring.id)));
    }
  }
  const touched = await accountsOf(tx, entryIds);
  // Deleting an opening balance withdraws the statement, or it would be written again.
  if (entry.kind === "opening") {
    await tx
      .update(financeAccount)
      .set({ statedBalance: null, balanceDate: null })
      .where(and(eq(financeAccount.workspaceId, workspaceId), inArray(financeAccount.id, touched)));
  }
  await tx.delete(financeEntry).where(and(eq(financeEntry.workspaceId, workspaceId), inArray(financeEntry.id, entryIds)));
  if (documentId) await tx.delete(financeDocument).where(eq(financeDocument.id, documentId));
  await putAwayFiles(tx, workspaceId, files.map((row) => row.fileId));
  await syncOpenings(tx, workspaceId, touched);
}
