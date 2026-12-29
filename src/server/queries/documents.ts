import "server-only";

import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { type DocumentKind, financeAccount, financeDocument, type FinanceDocument, financeEntry, financePosting } from "@/db/schema/ledger";
import { daysBetween, type IsoDate } from "@/lib/dates";
import { settlementKinds } from "@/lib/labels";
import { toUnits } from "@/lib/money";

import { postingsOf } from "./postings";
import { accountLabel } from "./account-label";

export type DocumentStatus = "open" | "partial" | "paid" | "overdue";

export type DocumentWithStatus = FinanceDocument & {
  /** The transaction that created the item (its bill or invoice). */
  entryId?: string;
  total: bigint;
  outstanding: bigint;
  status: DocumentStatus;
  /** Days until due (negative when overdue); null without a due date. */
  dueIn: number | null;
};

function withStatus(document: FinanceDocument, ledgerTotal: string | null, day: IsoDate): DocumentWithStatus {
  const sum = toUnits(ledgerTotal ?? "0");
  const outstanding = document.kind === "payable" ? -sum : sum;
  const total = toUnits(document.amount);
  const dueIn = document.dueDate ? daysBetween(day, document.dueDate) : null;
  const status: DocumentStatus =
    outstanding <= 0n ? "paid" : dueIn !== null && dueIn < 0 ? "overdue" : outstanding < total ? "partial" : "open";
  return { ...document, total, outstanding, status, dueIn };
}

/** Ledger total per document of one user (its open amount, signed). */
function documentTotals(workspaceId: string) {
  return db
    .select({
      documentId: financePosting.documentId,
      total: sql<string>`sum(${financePosting.amount})`.as("total"),
    })
    .from(financePosting)
    .where(and(eq(financePosting.workspaceId, workspaceId), sql`${financePosting.documentId} is not null`))
    .groupBy(financePosting.documentId)
    .as("document_totals");
}

export async function listDocuments(
  workspaceId: string,
  kind: DocumentKind,
  day: IsoDate,
  { status = "unpaid" }: { status?: "unpaid" | "paid" | "all" } = {},
) {
  const totals = documentTotals(workspaceId);
  const rows = await db
    .select({ document: financeDocument, total: totals.total })
    .from(financeDocument)
    .leftJoin(totals, eq(totals.documentId, financeDocument.id))
    .where(and(eq(financeDocument.workspaceId, workspaceId), eq(financeDocument.kind, kind)))
    .orderBy(sql`${financeDocument.dueDate} asc nulls last`, desc(financeDocument.issueDate));
  const entryIds = await creatingEntries(rows.map((row) => row.document.id));
  const documents = rows.map((row) => ({ ...withStatus(row.document, row.total, day), entryId: entryIds.get(row.document.id) }));
  if (status === "all") return documents;
  return documents.filter((d) => (status === "paid" ? d.status === "paid" : d.status !== "paid"));
}

/** documentId -> id of the payable/receivable entry that created it. */
async function creatingEntries(documentIds: string[]) {
  if (documentIds.length === 0) return new Map<string, string>();
  const rows = await db
    .selectDistinct({ documentId: financePosting.documentId, entryId: financePosting.entryId })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(and(inArray(financePosting.documentId, documentIds), inArray(financeEntry.kind, ["payable", "receivable"])));
  return new Map(rows.map((row) => [row.documentId!, row.entryId]));
}

export async function getDocument(workspaceId: string, id: string, day: IsoDate) {
  const totals = documentTotals(workspaceId);
  const [row] = await db
    .select({ document: financeDocument, total: totals.total })
    .from(financeDocument)
    .leftJoin(totals, eq(totals.documentId, financeDocument.id))
    .where(and(eq(financeDocument.id, id), eq(financeDocument.workspaceId, workspaceId)));
  if (!row) return undefined;
  const entryIds = await creatingEntries([id]);
  return { ...withStatus(row.document, row.total, day), entryId: entryIds.get(id) };
}

export const documentLine = alias(financePosting, "document_line");

export const moneyLine = alias(financePosting, "money_line");

/**
 * Payments and receipts on the given documents, oldest first: one row each, with the money
 * account it went through. (A settlement has two lines: the document's open-items line and the
 * money line.)
 */
async function settlementsOf(workspaceId: string, documentIds: string[]) {
  if (documentIds.length === 0) return [];
  const rows = await db
    .select({
      documentId: documentLine.documentId,
      entryId: financeEntry.id,
      date: financeEntry.date,
      /** On the open-items account, in the document currency. */
      amount: documentLine.amount,
      accountId: financeAccount.id,
      accountName: accountLabel(),
      moneyAmount: moneyLine.amount,
      moneyCurrency: moneyLine.currency,
    })
    .from(documentLine)
    .innerJoin(financeEntry, and(eq(financeEntry.id, documentLine.entryId), inArray(financeEntry.kind, settlementKinds)))
    .innerJoin(moneyLine, and(eq(moneyLine.entryId, financeEntry.id), isNull(moneyLine.documentId)))
    .innerJoin(financeAccount, eq(financeAccount.id, moneyLine.accountId))
    .where(and(eq(documentLine.workspaceId, workspaceId), inArray(documentLine.documentId, documentIds)))
    .orderBy(asc(financeEntry.date), asc(financeEntry.createdAt));
  return rows.map((row) => {
    const amount = toUnits(row.amount);
    const money = toUnits(row.moneyAmount);
    return {
      ...row,
      documentId: row.documentId!,
      amount: amount < 0n ? -amount : amount,
      money: { amount: money < 0n ? -money : money, currency: row.moneyCurrency },
    };
  });
}

/** A bill or invoice as its transaction shows it in lists. */
export type BillState = {
  status: DocumentStatus;
  dueDate: IsoDate | null;
  dueIn: number | null;
  /** Still to pay or receive, in the document currency. */
  outstanding: bigint;
  /** Money accounts it was paid from (bill) or received in (invoice), first payment first. */
  settledVia: string[];
  /** Date of the last payment or receipt. */
  settledOn: IsoDate | null;
};

/** States of the given documents, by document id. */
export async function billStates(workspaceId: string, documentIds: string[], day: IsoDate) {
  const states = new Map<string, BillState>();
  if (documentIds.length === 0) return states;
  const totals = documentTotals(workspaceId);
  const [rows, settlements] = await Promise.all([
    db
      .select({ document: financeDocument, total: totals.total })
      .from(financeDocument)
      .leftJoin(totals, eq(totals.documentId, financeDocument.id))
      .where(and(eq(financeDocument.workspaceId, workspaceId), inArray(financeDocument.id, documentIds))),
    settlementsOf(workspaceId, documentIds),
  ]);
  for (const row of rows) {
    const { status, dueDate, dueIn, outstanding } = withStatus(row.document, row.total, day);
    const own = settlements.filter((s) => s.documentId === row.document.id);
    states.set(row.document.id, {
      status,
      dueDate,
      dueIn,
      outstanding,
      settledVia: [...new Set(own.map((s) => s.accountName))],
      settledOn: own.at(-1)?.date ?? null,
    });
  }
  return states;
}

/** For payment and receipt entries: the bill or invoice each one settles, by entry id. */
export async function settledBills(workspaceId: string, entryIds: string[]) {
  const result = new Map<string, { entryId: string; description: string }>();
  if (entryIds.length === 0) return result;
  const rows = await db
    .select({ entryId: financePosting.entryId, documentId: financeDocument.id, description: financeDocument.description })
    .from(financePosting)
    .innerJoin(financeDocument, eq(financeDocument.id, financePosting.documentId))
    .where(and(eq(financePosting.workspaceId, workspaceId), inArray(financePosting.entryId, entryIds)));
  const creators = await creatingEntries(rows.map((row) => row.documentId));
  for (const row of rows) {
    const creator = creators.get(row.documentId);
    if (creator) result.set(row.entryId, { entryId: creator, description: row.description });
  }
  return result;
}

/** Payments or receipts on a document, oldest first, with their ledger lines and what the card charged on top. */
export async function documentPayments(workspaceId: string, documentId: string) {
  const settlements = await settlementsOf(workspaceId, [documentId]);
  const ids = settlements.map((s) => s.entryId);
  const [postings, fees] = await Promise.all([postingsOf(ids), cardFeesOf(workspaceId, ids)]);
  return settlements.map((settlement) => ({
    ...settlement,
    postings: postings.filter((p) => p.entryId === settlement.entryId),
    fees: fees.filter((fee) => fee.feeOfId === settlement.entryId),
  }));
}

/** The card fees recorded with these payments: each is an expense of its own. */
async function cardFeesOf(workspaceId: string, paymentIds: string[]) {
  if (paymentIds.length === 0) return [];
  const rows = await db
    .select({
      entryId: financeEntry.id,
      feeOfId: financeEntry.feeOfId,
      currency: financeEntry.currency,
      total: sql<string>`sum(${financePosting.weight}) filter (where ${financePosting.weight} > 0)`,
    })
    .from(financeEntry)
    .innerJoin(financePosting, eq(financePosting.entryId, financeEntry.id))
    .where(and(eq(financeEntry.workspaceId, workspaceId), inArray(financeEntry.feeOfId, paymentIds)))
    .groupBy(financeEntry.id);
  return rows.map(({ total, ...row }) => ({ ...row, units: toUnits(total) }));
}

export type DocumentPayment = Awaited<ReturnType<typeof documentPayments>>[number];
