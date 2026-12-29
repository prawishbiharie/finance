import "server-only";

import { and, eq, inArray, ne, sql } from "drizzle-orm";

import { type DocumentKind, financeDocument, financeEntry, financePosting } from "@/db/schema/ledger";
import { toUnits } from "@/lib/money";

import { FinanceError, type Tx } from "./core";

/**
 * A payable or receivable, locked until the transaction ends. What is open or paid on it is read
 * after this, so two payments at once can't both count the same open amount.
 */
export async function lockDocument(tx: Tx, workspaceId: string, id: string) {
  const [document] = await tx
    .select()
    .from(financeDocument)
    .where(and(eq(financeDocument.id, id), eq(financeDocument.workspaceId, workspaceId)))
    .for("update");
  if (!document) throw new FinanceError("That item does not exist.");
  return document;
}

/** The document an entry created (payable/receivable entries only). */
export async function createdDocumentId(tx: Tx, entryId: string) {
  const [row] = await tx
    .select({ documentId: financePosting.documentId })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(
      and(
        eq(financePosting.entryId, entryId),
        inArray(financeEntry.kind, ["payable", "receivable"]),
        sql`${financePosting.documentId} is not null`,
      ),
    );
  return row?.documentId ?? undefined;
}

/** The entry that created a document (its bill or invoice). */
export async function creatingEntryId(tx: Tx, documentId: string) {
  const [row] = await tx
    .select({ entryId: financePosting.entryId })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(and(eq(financePosting.documentId, documentId), inArray(financeEntry.kind, ["payable", "receivable"])));
  return row?.entryId;
}

/** Date of the earliest payment or receipt on a document, leaving out the entry that created it. */
export async function firstPaymentDate(tx: Tx, documentId: string, creatorId: string) {
  const [row] = await tx
    .select({ date: financeEntry.date })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(and(eq(financePosting.documentId, documentId), ne(financePosting.entryId, creatorId)))
    .orderBy(financeEntry.date)
    .limit(1);
  return row?.date;
}

/** What is still open on a document, in its currency (positive while unpaid). */
export async function outstanding(tx: Tx, documentId: string, kind: DocumentKind, { excludeEntryId }: { excludeEntryId?: string } = {}) {
  const [row] = await tx
    .select({ total: sql<string>`coalesce(sum(${financePosting.amount}), 0)` })
    .from(financePosting)
    .where(
      and(
        eq(financePosting.documentId, documentId),
        excludeEntryId ? ne(financePosting.entryId, excludeEntryId) : undefined,
      ),
    );
  const total = toUnits(row.total);
  return kind === "payable" ? -total : total;
}
