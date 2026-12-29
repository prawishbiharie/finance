import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, notInArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { type EntryKind, financeAccount, financeEntry, financeEntryTag, financePayee, financePosting, financeTag } from "@/db/schema/ledger";
import { feeCategory } from "@/lib/card-fee";
import type { IsoDate } from "@/lib/dates";
import { settlementKinds } from "@/lib/labels";
import { toUnits } from "@/lib/money";
import type { LastTime, LastTimes, PayeeChoice, PayeeDefault, PayTo } from "@/lib/payees";
import { alsoCalled } from "@/server/service/payees";

import { settledBills } from "./documents";

/** Names differing only in capitals are one payee, shown as it was last written. */
const latestSpelling = sql<string>`(array_agg(${financeEntry.counterparty} order by ${financeEntry.date} desc, ${financeEntry.createdAt} desc))[1]`;

/** Every payee, for the dropdown in forms: the latest used first. */
export async function recentCounterparties(workspaceId: string): Promise<PayeeChoice[]> {
  const added = await db.select({ name: financePayee.name, aliases: financePayee.aliases }).from(financePayee).where(eq(financePayee.workspaceId, workspaceId));
  const rows = await db
    .select({ name: latestSpelling })
    .from(financeEntry)
    .where(and(eq(financeEntry.workspaceId, workspaceId), sql`${financeEntry.counterparty} is not null`))
    .groupBy(sql`lower(${financeEntry.counterparty})`)
    .orderBy(sql`max(${financeEntry.date}) desc`);
  // Ones added by hand and not used yet come first: they were just added to be picked.
  const used = new Set(rows.map((row) => row.name.toLowerCase()));
  const aliases = new Map(added.map((row) => [row.name.toLowerCase(), row.aliases]));
  return [
    ...added.filter((row) => !used.has(row.name.toLowerCase())),
    ...rows.map((row) => ({ name: row.name, aliases: aliases.get(row.name.toLowerCase()) ?? [] })),
  ];
}

/** The user's tags, by name, with how many transactions carry each and the latest of those. */
export async function listTags(workspaceId: string) {
  return db
    .select({
      id: financeTag.id,
      name: financeTag.name,
      color: financeTag.color,
      entries: sql<number>`count(${financeEntryTag.entryId})::int`,
      last: sql<IsoDate | null>`max(${financeEntry.date})`,
    })
    .from(financeTag)
    .leftJoin(financeEntryTag, eq(financeEntryTag.tagId, financeTag.id))
    .leftJoin(financeEntry, eq(financeEntry.id, financeEntryTag.entryId))
    .where(eq(financeTag.workspaceId, workspaceId))
    .groupBy(financeTag.id)
    .orderBy(asc(sql`lower(${financeTag.name})`));
}

/** Which tags each tagged transaction carries. */
export async function entryTagIds(workspaceId: string) {
  const rows = await db
    .select({ entryId: financeEntryTag.entryId, tagId: financeEntryTag.tagId })
    .from(financeEntryTag)
    .innerJoin(financeTag, eq(financeTag.id, financeEntryTag.tagId))
    .where(eq(financeTag.workspaceId, workspaceId));
  const byEntry = new Map<string, Set<string>>();
  for (const row of rows) byEntry.set(row.entryId, (byEntry.get(row.entryId) ?? new Set()).add(row.tagId));
  return byEntry;
}

/** Tag options for pickers. */
export async function tagOptions(workspaceId: string) {
  return db
    .select({ id: financeTag.id, name: financeTag.name, color: financeTag.color })
    .from(financeTag)
    .where(eq(financeTag.workspaceId, workspaceId))
    .orderBy(asc(sql`lower(${financeTag.name})`));
}

/** Everyone money went to or came from, with how often and when last, and those added by hand. */
export async function listPayees(workspaceId: string) {
  const rows = await db
    .select({
      name: latestSpelling,
      entries: sql<number>`count(*)::int`,
      first: sql<IsoDate>`min(${financeEntry.date})`,
      last: sql<IsoDate>`max(${financeEntry.date})`,
    })
    .from(financeEntry)
    .where(
      and(
        eq(financeEntry.workspaceId, workspaceId),
        // A bill and its payments are one transaction with the payee.
        notInArray(financeEntry.kind, settlementKinds),
        sql`coalesce(${financeEntry.counterparty}, '') <> ''`,
      ),
    )
    .groupBy(sql`lower(${financeEntry.counterparty})`);
  const added = await db.select({ name: financePayee.name, kind: financePayee.kind, aliases: financePayee.aliases }).from(financePayee).where(eq(financePayee.workspaceId, workspaceId));
  const kept = new Map(added.map((row) => [row.name.toLowerCase(), row]));
  const used = new Set(rows.map((row) => row.name.toLowerCase()));
  return [
    ...rows.map((row) => ({ ...row, added: false })),
    ...added.filter((row) => !used.has(row.name.toLowerCase())).map((row) => ({ name: row.name, entries: 0, first: null, last: null, added: true })),
  ]
    .map((payee) => {
      const own = kept.get(payee.name.toLowerCase());
      return { ...payee, kind: own?.kind ?? null, aliases: own?.aliases ?? [] };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The payees that have a picture, by lower-case name, each with a version that changes with it. */
export async function payeePictures(workspaceId: string) {
  const rows = await db
    .select({ name: financePayee.name, updatedAt: financePayee.updatedAt })
    .from(financePayee)
    .where(and(eq(financePayee.workspaceId, workspaceId), isNotNull(financePayee.picture)));
  return Object.fromEntries(rows.map((row) => [row.name.toLowerCase(), row.updatedAt.getTime()]));
}

/** What is kept about one payee; undefined when nothing was. */
export async function getPayee(workspaceId: string, name: string) {
  const [row] = await db
    .select()
    .from(financePayee)
    .where(and(eq(financePayee.workspaceId, workspaceId), sql`lower(${financePayee.name}) = lower(${name})`));
  return row;
}

/** The category and account each payee fills in, for the transaction form. Archived ones are left out. */
export async function payeeDefaults(workspaceId: string): Promise<PayeeDefault[]> {
  const rows = await db.select().from(financePayee).where(eq(financePayee.workspaceId, workspaceId));
  const accounts = await db
    .select({ id: financeAccount.id })
    .from(financeAccount)
    .where(and(eq(financeAccount.workspaceId, workspaceId), isNull(financeAccount.archivedAt)));
  const open = new Set(accounts.map((a) => a.id));
  const kept = (id: string | null) => (id && open.has(id) ? id : null);
  return rows.map((row) => ({ name: row.name, categoryId: kept(row.categoryId), accountId: kept(row.accountId) }));
}

/** The payee that is also called so: by its bank, or before it was renamed. */
export async function payeeAlsoCalled(workspaceId: string, name: string) {
  const [row] = await db
    .select({ name: financePayee.name })
    .from(financePayee)
    .where(and(eq(financePayee.workspaceId, workspaceId), alsoCalled(name)))
    .orderBy(asc(financePayee.createdAt))
    .limit(1);
  return row?.name;
}

/** Where to pay each payee whose account number is known, by lower-case name. */
export async function payTo(workspaceId: string): Promise<Record<string, PayTo>> {
  const rows = await db
    .select({ name: financePayee.name, bank: financePayee.bank, accountNumber: financePayee.accountNumber })
    .from(financePayee)
    .where(and(eq(financePayee.workspaceId, workspaceId), isNotNull(financePayee.accountNumber)));
  return Object.fromEntries(rows.map(({ name, bank, accountNumber }) => [name.toLowerCase(), { bank, accountNumber: accountNumber! }]));
}

const recorded: Record<"expense" | "income", EntryKind[]> = { expense: ["expense", "payable"], income: ["income", "receivable"] };
const paid: Record<"expense" | "income", EntryKind[]> = { expense: ["expense", "payment"], income: ["income", "receipt"] };

/**
 * The category, account and currency of the latest transaction with each payee, for expenses and
 * income apart. A bill's account is the one it was paid from. Split over several categories, it
 * has none to suggest, unless the rest is the card's fee.
 */
export async function lastTimes(workspaceId: string): Promise<LastTimes> {
  const payee = sql<string>`lower(${financeEntry.counterparty})`;
  const latest = (kinds: EntryKind[]) =>
    db
      .selectDistinctOn([payee], { payee: payee.as("payee"), id: financeEntry.id })
      .from(financeEntry)
      .where(and(eq(financeEntry.workspaceId, workspaceId), inArray(financeEntry.kind, kinds), sql`coalesce(${financeEntry.counterparty}, '') <> ''`))
      .orderBy(payee, desc(financeEntry.date), desc(financeEntry.createdAt), desc(financeEntry.id));
  const linesOf = (kinds: EntryKind[]) => {
    const last = latest(kinds).as("last");
    return db
      .select({ payee: last.payee, id: financeAccount.id, name: financeAccount.name, type: financeAccount.type, accountCurrency: financeAccount.currency, currency: financeEntry.currency })
      .from(last)
      .innerJoin(financeEntry, eq(financeEntry.id, last.id))
      .innerJoin(financePosting, eq(financePosting.entryId, last.id))
      .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId));
  };
  const result: LastTimes = {};
  const note = (name: string, type: "expense" | "income", found: LastTime) => {
    result[name] = { ...result[name], [type]: { ...result[name]?.[type], ...found } };
  };
  const types = ["expense", "income"] as const;
  const [entries, payments] = await Promise.all([
    Promise.all(types.map((type) => linesOf(recorded[type]))),
    Promise.all(types.map((type) => linesOf(paid[type]))),
  ]);
  types.forEach((type, i) => {
    for (const [name, lines] of Map.groupBy(entries[i].filter((line) => line.type === type), (line) => line.payee)) {
      const fee = lines.length > 1 ? feeCategory(lines) : undefined;
      const own = new Set(lines.filter((line) => line.id !== fee?.id).map((line) => line.id));
      if (own.size === 1) note(name, type, { categoryId: [...own][0] });
    }
    // Only money accounts have a currency of their own.
    for (const line of payments[i]) if (line.accountCurrency) note(line.payee, type, { accountId: line.id, currency: line.currency });
  });
  return result;
}

/** The last time money went to a payee, or came from it: a transaction, or a payment of its bill. */
export async function lastPaid(workspaceId: string, name: string, type: "expense" | "income", today: IsoDate) {
  const [entry] = await db
    .select({
      id: financeEntry.id,
      date: financeEntry.date,
      currency: financeEntry.currency,
      total: sql<string>`sum(${financePosting.weight}) filter (where ${financePosting.weight} > 0)`,
    })
    .from(financeEntry)
    .innerJoin(financePosting, eq(financePosting.entryId, financeEntry.id))
    .where(
      and(
        eq(financeEntry.workspaceId, workspaceId),
        sql`lower(${financeEntry.counterparty}) = lower(${name})`,
        inArray(financeEntry.kind, paid[type]),
        lte(financeEntry.date, today),
      ),
    )
    .groupBy(financeEntry.id)
    .orderBy(desc(financeEntry.date), desc(financeEntry.createdAt), desc(financeEntry.id))
    .limit(1);
  if (!entry) return undefined;
  // A payment is shown inside its bill.
  const bill = (await settledBills(workspaceId, [entry.id])).get(entry.id);
  return { entryId: bill?.entryId ?? entry.id, date: entry.date, amount: toUnits(entry.total), currency: entry.currency };
}
