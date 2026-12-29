import "server-only";

import { and, asc, count, desc, eq, exists, gte, ilike, inArray, isNotNull, lte, ne, notExists, notInArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { financeFile } from "@/db/schema";
import {
  type EntryKind,
  financeAccount,
  financeAttachment,
  financeEntry,
  financeEntryTag,
  financePayee,
  financePosting,
  financeTag,
} from "@/db/schema/ledger";
import { accountKinds, categoryIcon } from "@/lib/accounts";
import type { IsoDate } from "@/lib/dates";
import { settlementKinds } from "@/lib/labels";
import { likePattern } from "@/lib/like";
import { toUnits } from "@/lib/money";
import { toUploadedFile } from "@/server/files";

import { addTo, type Amounts } from "./amounts";
import { billStates, documentLine, getDocument, moneyLine, settledBills } from "./documents";
import { postingsOf, type PostingRow } from "./postings";
import { datedConverter, type Rates, unitsInBase } from "./rates";

/** Entries of one payee; names differing only in capitals are the same one. */
export const payeeIs = (name: string) => sql`lower(${financeEntry.counterparty}) = lower(${name})`;

/** Entries of a payee that one of its other names finds. */
const payeeAlsoLike = (q: string) => sql`exists (
  select 1 from ${financePayee}, unnest(${financePayee.aliases}) as also
  where ${financePayee.workspaceId} = ${financeEntry.workspaceId} and lower(${financePayee.name}) = lower(${financeEntry.counterparty}) and also ilike ${likePattern(q)}
)`;

export type EntryFilters = {
  q?: string;
  accountId?: string;
  /** Any of these accounts. */
  accountIds?: string[];
  recurringId?: string;
  kind?: EntryKind;
  tagId?: string;
  /** Exact payee name. */
  payee?: string;
  /** Only entries with a receipt or document attached. */
  receipts?: boolean;
  from?: IsoDate;
  to?: IsoDate;
  page?: number;
};

export type EntryRow = Awaited<ReturnType<typeof listEntries>>["entries"][number];

export const PAGE_SIZE = 50;

/**
 * How an entry reads in a list: the total moved, where it came from and where it went.
 * Debits are "to", credits are "from" (Card -> Groceries, Salary -> Bank).
 */
function summarize(postings: PostingRow[]) {
  const debits = postings.filter((p) => toUnits(p.amount) > 0n);
  const credits = postings.filter((p) => toUnits(p.amount) < 0n);
  /** Amount on the money account side, when it is in another currency (e.g. charged in EUR). */
  const money = postings.find((p) => accountKinds[p.accountKind].group === "money");
  // An opening balance is what the account stood at: overdrawn or owed is a minus, as on the account.
  const opening = money && postings.some((p) => p.accountKind === "equity");
  const total = opening ? toUnits(money.weight) : debits.reduce((sum, p) => sum + toUnits(p.weight), 0n);
  const names = (group: "category" | "account") =>
    [...new Set(postings.filter((p) => (accountKinds[p.accountKind].group === "category") === (group === "category")).map((p) => p.accountName))];
  return {
    total,
    from: credits.map((p) => p.accountName),
    to: debits.map((p) => p.accountName),
    /** Income or expense categories. */
    categories: names("category"),
    /** The first category's icon; transfers have none. */
    icon: postings.filter((p) => accountKinds[p.accountKind].group === "category").map((p) => categoryIcon(p.accountIcon, p.accountKind))[0],
    /** Money accounts and open items (payables, receivables) it moved through. */
    // Postings come debits first, so reversed this reads from where it left to where it went.
    accounts: names("account").reverse(),
    money: money ? { amount: toUnits(money.amount), currency: money.currency } : undefined,
  };
}

/** Tags of the given entries, by entry id, sorted by name. */
async function tagsOf(entryIds: string[]) {
  const byEntry = new Map<string, { id: string; name: string; color: string }[]>();
  if (entryIds.length === 0) return byEntry;
  const rows = await db
    .select({ entryId: financeEntryTag.entryId, id: financeTag.id, name: financeTag.name, color: financeTag.color })
    .from(financeEntryTag)
    .innerJoin(financeTag, eq(financeTag.id, financeEntryTag.tagId))
    .where(inArray(financeEntryTag.entryId, entryIds))
    .orderBy(asc(financeTag.name));
  for (const { entryId, ...tag } of rows) byEntry.set(entryId, [...(byEntry.get(entryId) ?? []), tag]);
  return byEntry;
}

/** Entries with a line on one of these accounts, or a bill or invoice paid from or received in one. */
export function onAccounts(ids: string[]) {
  return or(
    exists(
      db
        .select({ one: sql`1` })
        .from(financePosting)
        .where(and(eq(financePosting.entryId, financeEntry.id), inArray(financePosting.accountId, ids))),
    ),
    exists(
      db
        .select({ one: sql`1` })
        .from(financePosting)
        .innerJoin(
          documentLine,
          and(eq(documentLine.documentId, financePosting.documentId), ne(documentLine.entryId, financePosting.entryId)),
        )
        .innerJoin(moneyLine, and(eq(moneyLine.entryId, documentLine.entryId), inArray(moneyLine.accountId, ids)))
        .where(eq(financePosting.entryId, financeEntry.id)),
    ),
  );
}

/**
 * The WHERE conditions for entry filters. Payments of bills and invoices are left out: they show
 * inside their bill or invoice, which in turn counts as on the account it was paid from.
 */
function entryConditions(workspaceId: string, filters: EntryFilters): (SQL | undefined)[] {
  return [
    eq(financeEntry.workspaceId, workspaceId),
    notInArray(financeEntry.kind, settlementKinds),
    filters.kind ? eq(financeEntry.kind, filters.kind) : undefined,
    filters.recurringId ? eq(financeEntry.recurringId, filters.recurringId) : undefined,
    filters.from ? gte(financeEntry.date, filters.from) : undefined,
    filters.to ? lte(financeEntry.date, filters.to) : undefined,
    filters.payee ? payeeIs(filters.payee) : undefined,
    filters.tagId
      ? exists(
          db
            .select({ one: sql`1` })
            .from(financeEntryTag)
            .where(and(eq(financeEntryTag.entryId, financeEntry.id), eq(financeEntryTag.tagId, filters.tagId))),
        )
      : undefined,
    filters.receipts
      ? exists(db.select({ one: sql`1` }).from(financeAttachment).where(eq(financeAttachment.entryId, financeEntry.id)))
      : undefined,
    filters.q
      ? or(ilike(financeEntry.description, likePattern(filters.q)), ilike(financeEntry.counterparty, likePattern(filters.q)), payeeAlsoLike(filters.q))
      : undefined,
    filters.accountId ? onAccounts([filters.accountId]) : undefined,
    filters.accountIds?.length ? onAccounts(filters.accountIds) : undefined,
  ];
}

/**
 * Which category lines of the matching entries count towards totals. Filtered on a category, only
 * its own part of a split does, or the total would not be what the category's page says.
 */
function countedLines(filters: EntryFilters) {
  if (!filters.accountId) return undefined;
  const chosen = alias(financeAccount, "chosen");
  return or(
    eq(financePosting.accountId, filters.accountId),
    notExists(db.select({ one: sql`1` }).from(chosen).where(and(eq(chosen.id, filters.accountId), inArray(chosen.type, ["income", "expense"])))),
  );
}

/** The part of a split that is on the category filtered on; nothing for the rest. */
function partOn(accountId: string | undefined, postings: PostingRow[]) {
  const categories = postings.filter((p) => accountKinds[p.accountKind].group === "category");
  const own = categories.find((p) => p.accountId === accountId);
  if (!own || categories.length < 2) return undefined;
  const units = toUnits(own.weight);
  return { name: own.accountName, total: units < 0n ? -units : units };
}

/** A page of transactions. `day` (today) tells whether a bill among them is overdue. */
export async function listEntries(
  workspaceId: string,
  filters: EntryFilters,
  { day, pageSize = PAGE_SIZE }: { day: IsoDate; pageSize?: number },
) {
  const page = Math.max(1, filters.page ?? 1);
  const conditions = entryConditions(workspaceId, filters);

  const [entries, [{ total }]] = await Promise.all([
    db
      .select()
      .from(financeEntry)
      .where(and(...conditions))
      // An import gives all its rows one moment: without the id, pages could repeat some and miss others.
      .orderBy(desc(financeEntry.date), desc(financeEntry.createdAt), desc(financeEntry.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ total: count() }).from(financeEntry).where(and(...conditions)),
  ]);

  const ids = entries.map((e) => e.id);
  const [postings, tags, attachmentCounts] = await Promise.all([
    postingsOf(ids),
    tagsOf(ids),
    ids.length
      ? db
          .select({ entryId: financeAttachment.entryId, files: count() })
          .from(financeAttachment)
          .where(inArray(financeAttachment.entryId, ids))
          .groupBy(financeAttachment.entryId)
      : [],
  ]);
  const files = new Map(attachmentCounts.map((row) => [row.entryId, row.files]));
  const linesOf = new Map<string, typeof postings>();
  for (const posting of postings) {
    const lines = linesOf.get(posting.entryId);
    if (lines) lines.push(posting);
    else linesOf.set(posting.entryId, [posting]);
  }
  // Bills and invoices: their state, and the accounts they were paid from or received in.
  const documentOf = new Map<string, string>();
  for (const entry of entries) {
    if (entry.kind !== "payable" && entry.kind !== "receivable") continue;
    const documentId = linesOf.get(entry.id)?.find((p) => p.documentId)?.documentId;
    if (documentId) documentOf.set(entry.id, documentId);
  }
  const bills = await billStates(workspaceId, [...documentOf.values()], day);

  return {
    entries: entries.map((entry) => {
      const lines = linesOf.get(entry.id) ?? [];
      const summary = summarize(lines);
      const bill = documentOf.has(entry.id) ? bills.get(documentOf.get(entry.id)!) : undefined;
      // Once paid, the money account takes the place of Payables or Receivables.
      const settled = bill && bill.settledVia.length > 0 ? bill.settledVia : undefined;
      return {
        ...entry,
        ...summary,
        ...(settled && entry.kind === "payable" ? { from: settled } : {}),
        ...(settled && entry.kind === "receivable" ? { to: settled } : {}),
        bill,
        part: partOn(filters.accountId, lines),
        tags: tags.get(entry.id) ?? [],
        files: files.get(entry.id) ?? 0,
      };
    }),
    page,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    total,
  };
}

/**
 * Income and spending of every entry matching the filters (not just one page), per currency:
 * what landed on income and expense categories. Refunds lower spending; transfers and payments
 * of bills count nothing (the bill itself already did).
 */
export async function entryTotals(workspaceId: string, filters: Omit<EntryFilters, "page">) {
  const dated = await datedConverter(workspaceId);
  const rows = await db
    .select({
      type: financeAccount.type,
      currency: financePosting.currency,
      date: financeEntry.date,
      total: financePosting.amount,
    })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .where(and(...entryConditions(workspaceId, filters), countedLines(filters), inArray(financeAccount.type, ["income", "expense"])));
  const income: Amounts = new Map();
  const spending: Amounts = new Map();
  for (const row of rows) {
    const [currency, units] = dated(toUnits(row.total), row.currency, row.date);
    if (row.type === "income") addTo(income, currency, -units);
    else addTo(spending, currency, units);
  }
  return { income, spending };
}

/**
 * Figures over every entry matching the filters, in the base currency: the net of each day
 * (income less spending), the largest and average expense, and the first and last dates.
 * Amounts in a currency without a rate are left out.
 */
export async function entryStats(workspaceId: string, filters: Omit<EntryFilters, "page">, baseCurrency: string, rates: Rates) {
  const conditions = entryConditions(workspaceId, filters);
  const dated = await datedConverter(workspaceId);
  const [rows, [dates]] = await Promise.all([
    db
      .select({
        entryId: financeEntry.id,
        date: financeEntry.date,
        type: financeAccount.type,
        currency: financePosting.currency,
        total: financePosting.amount,
      })
      .from(financePosting)
      .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
      .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
      .where(and(...conditions, countedLines(filters), inArray(financeAccount.type, ["income", "expense"]))),
    db
      .select({ first: sql<string | null>`min(${financeEntry.date})`, last: sql<string | null>`max(${financeEntry.date})` })
      .from(financeEntry)
      .where(and(...conditions)),
  ]);

  const days = new Map<IsoDate, bigint>();
  const expenses = new Map<string, bigint>();
  for (const row of rows) {
    const [currency, converted] = dated(toUnits(row.total), row.currency, row.date);
    const units = unitsInBase(converted, currency, baseCurrency, rates);
    if (units === undefined) continue;
    // Stored debit-positive: income is a credit and spending a debit, so the net is the negation.
    days.set(row.date, (days.get(row.date) ?? 0n) - units);
    if (row.type === "expense") expenses.set(row.entryId, (expenses.get(row.entryId) ?? 0n) + units);
  }
  // Refunds are negative spending: they are not expenses to average.
  const spent = [...expenses.values()].filter((units) => units > 0n);
  return {
    days,
    largestExpense: spent.reduce((max, units) => (units > max ? units : max), 0n),
    averageExpense: spent.length ? spent.reduce((sum, units) => sum + units, 0n) / BigInt(spent.length) : 0n,
    first: dates.first,
    last: dates.last,
  };
}

/** Every entry matching the filters, newest first, for a download. */
export async function exportEntries(workspaceId: string, filters: Omit<EntryFilters, "page">, day: IsoDate) {
  const all: EntryRow[] = [];
  for (let page = 1; ; page++) {
    const result = await listEntries(workspaceId, { ...filters, page }, { day, pageSize: 500 });
    all.push(...result.entries);
    if (page >= result.pages) return all;
  }
}

export async function recentEntries(workspaceId: string, day: IsoDate, limit = 8) {
  const { entries } = await listEntries(workspaceId, { page: 1 }, { day, pageSize: limit });
  return entries;
}

/** One transaction with its lines, linked open item and attachments. */
export async function getEntry(workspaceId: string, id: string, day: IsoDate) {
  const [entry] = await db
    .select()
    .from(financeEntry)
    .where(and(eq(financeEntry.id, id), eq(financeEntry.workspaceId, workspaceId)));
  if (!entry) return undefined;

  const [postings, tags, files] = await Promise.all([
    postingsOf([id]),
    tagsOf([id]),
    db
      .select({ id: financeFile.id, name: financeFile.name, contentType: financeFile.contentType, size: financeFile.size })
      .from(financeAttachment)
      .innerJoin(financeFile, eq(financeFile.id, financeAttachment.fileId))
      .where(eq(financeAttachment.entryId, id))
      .orderBy(asc(financeFile.createdAt)),
  ]);
  // The expense this refunds, or the refunds recorded from it.
  const related = await db
    .select({ id: financeEntry.id, description: financeEntry.description, date: financeEntry.date, currency: financeEntry.currency, refundOfId: financeEntry.refundOfId })
    .from(financeEntry)
    .where(and(eq(financeEntry.workspaceId, workspaceId), or(eq(financeEntry.refundOfId, id), entry.refundOfId ? eq(financeEntry.id, entry.refundOfId) : undefined)))
    .orderBy(asc(financeEntry.date));
  const refundEntries = related.filter((r) => r.refundOfId === id);
  const refundPostings = await postingsOf(refundEntries.map((r) => r.id));
  const refunds = refundEntries.map((r) => ({ ...r, total: summarize(refundPostings.filter((p) => p.entryId === r.id)).total }));
  const documentId = postings.find((p) => p.documentId)?.documentId;
  const document = documentId ? await getDocument(workspaceId, documentId, day) : undefined;
  const feeOf = entry.feeOfId ? (await settledBills(workspaceId, [entry.feeOfId])).get(entry.feeOfId) : undefined;
  // An opening entry can sit before the day its balance was stated: the form edits that day.
  const [statement] =
    entry.kind === "opening"
      ? await db
          .select({ date: financeAccount.balanceDate })
          .from(financeAccount)
          .where(and(inArray(financeAccount.id, postings.map((p) => p.accountId)), isNotNull(financeAccount.balanceDate)))
      : [];
  return {
    entry,
    balanceDate: statement?.date ?? null,
    postings,
    document,
    /** True when this entry created the payable/receivable (rather than paying it). */
    createsDocument: entry.kind === "payable" || entry.kind === "receivable",
    refunds,
    refundOf: related.find((r) => r.id === entry.refundOfId),
    /** On a card's fee: the bill whose payment it came on top of. */
    feeOf,
    attachments: files.map(toUploadedFile),
    tags: tags.get(id) ?? [],
    ...summarize(postings),
  };
}

export type EntryDetail = NonNullable<Awaited<ReturnType<typeof getEntry>>>;
