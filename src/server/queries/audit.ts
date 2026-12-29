import "server-only";

import { and, asc, desc, eq, exists, ilike, inArray, isNotNull, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import {
  financeAccount,
  financeAuditChange,
  financeAuditEvent,
  financeEntry,
  financeFile,
  financeGoal,
  financePosting,
  financeRecurring,
  financeRule,
  financeTag,
} from "@/db/schema";
import { auditActions, auditSubjects, canRestore, netChanges, type AuditAction, type AuditChange, type AuditRecord } from "@/lib/audit";
import { describeItems, type AuditItem, type AuditNames } from "@/lib/audit-describe";
import type { AuditFilterParams } from "@/lib/audit-filters";
import { standardFormat, type Format } from "@/lib/format";
import { likePattern } from "@/lib/like";
import type { SplitLine } from "@/lib/splits";
import { getSettings } from "@/server/service/settings";

const PAGE = 50;
/** Changes read per event for a list; what is beyond it is only counted. */
const PER_EVENT = 120;

type Event = typeof financeAuditEvent.$inferSelect;
type Row = typeof financeAuditChange.$inferSelect;

/** One line of the log. */
export type AuditEvent = Pick<Event, "id" | "at" | "action" | "detail" | "actorName"> & {
  items: AuditItem[];
  /** How many things it changed by itself, also those not read. */
  total: number;
  /** What was deleted can still be put back. */
  restorable: boolean;
};

/* ------------------------------ Reading what happened ------------------------------ */

const strings = (values: unknown[]) => [...new Set(values.filter((value): value is string => typeof value === "string" && value !== ""))];

/** The names behind the ids in these rows: from the books, else from when the log last saw them. */
async function namesFor(workspaceId: string, changes: AuditChange[]): Promise<AuditNames> {
  const records = changes.flatMap((change) => [change.before, change.after].filter((record): record is AuditRecord => record !== null));
  const of = (column: string) => strings(records.map((record) => record[column]));
  const items = (...tables: string[]) => strings(changes.filter((change) => tables.includes(change.table)).map((change) => change.itemId));
  const accountIds = strings([
    ...of("account_id"),
    ...of("category_id"),
    ...records.flatMap((record) => ((record.splits ?? []) as SplitLine[]).map((line) => line.categoryId)),
    ...items("finance_budget", "finance_reconciliation"),
  ]);
  const entryIds = strings([...of("refund_of_id"), ...of("fee_of_id"), ...items("finance_entry", "finance_posting", "finance_entry_tag", "finance_attachment")]);
  const documentIds = items("finance_document");
  const tagIds = of("tag_id");
  const recurringIds = of("recurring_id");
  const fileIds = of("file_id");

  const none = Promise.resolve([]);
  const [accounts, entries, tags, recurring, files, documents] = await Promise.all([
    accountIds.length
      ? db
          .select({ id: financeAccount.id, name: financeAccount.name, kind: financeAccount.kind, currency: financeAccount.currency })
          .from(financeAccount)
          .where(and(eq(financeAccount.workspaceId, workspaceId), inArray(financeAccount.id, accountIds)))
      : none,
    entryIds.length
      ? db
          .select({ id: financeEntry.id, kind: financeEntry.kind, description: financeEntry.description, date: financeEntry.date })
          .from(financeEntry)
          .where(and(eq(financeEntry.workspaceId, workspaceId), inArray(financeEntry.id, entryIds)))
      : none,
    tagIds.length ? db.select({ id: financeTag.id, name: financeTag.name }).from(financeTag).where(and(eq(financeTag.workspaceId, workspaceId), inArray(financeTag.id, tagIds))) : none,
    recurringIds.length
      ? db.select({ id: financeRecurring.id, name: financeRecurring.name }).from(financeRecurring).where(and(eq(financeRecurring.workspaceId, workspaceId), inArray(financeRecurring.id, recurringIds)))
      : none,
    fileIds.length ? db.select({ id: financeFile.id, name: financeFile.name }).from(financeFile).where(and(eq(financeFile.workspaceId, workspaceId), inArray(financeFile.id, fileIds))) : none,
    documentIds.length
      ? db
          .select({ id: financePosting.documentId, entryId: financePosting.entryId })
          .from(financePosting)
          .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
          .where(and(eq(financePosting.workspaceId, workspaceId), inArray(financePosting.documentId, documentIds), inArray(financeEntry.kind, ["payable", "receivable"])))
      : none,
  ]);
  const names: AuditNames = {
    accounts: new Map(accounts.map((row) => [row.id, row])),
    entries: new Map(entries.map((row) => [row.id, row])),
    others: new Map([...tags, ...recurring, ...files].map((row) => [row.id, row.name])),
    documents: new Map(documents.map((row) => [row.id!, row.entryId])),
  };

  const missing = [
    ...accountIds.filter((id) => !names.accounts.has(id)),
    ...entryIds.filter((id) => !names.entries.has(id)),
    ...[...tagIds, ...recurringIds].filter((id) => !names.others.has(id)),
  ];
  if (missing.length > 0) {
    const last = await db
      .selectDistinctOn([financeAuditChange.rowId], { id: financeAuditChange.rowId, table: financeAuditChange.table, record: sql<AuditRecord>`coalesce(${financeAuditChange.after}, ${financeAuditChange.before})` })
      .from(financeAuditChange)
      .innerJoin(financeAuditEvent, eq(financeAuditEvent.id, financeAuditChange.eventId))
      .where(and(eq(financeAuditEvent.workspaceId, workspaceId), inArray(financeAuditChange.rowId, missing)))
      .orderBy(financeAuditChange.rowId, desc(financeAuditChange.id));
    for (const { id, table, record } of last) {
      if (table === "finance_account") names.accounts.set(id, record as never);
      else if (table === "finance_entry") names.entries.set(id, record as never);
      else names.others.set(id, String(record.name));
    }
  }
  return names;
}

/** The base currency just before and after an event, from when it was changed. */
async function baseCurrencies(workspaceId: string) {
  const [settings, moves] = await Promise.all([
    getSettings(workspaceId),
    db
      .select({ eventId: financeAuditChange.eventId, before: sql<string>`${financeAuditChange.before}->>'base_currency'`, after: sql<string>`${financeAuditChange.after}->>'base_currency'` })
      .from(financeAuditChange)
      .innerJoin(financeAuditEvent, eq(financeAuditEvent.id, financeAuditChange.eventId))
      .where(and(eq(financeAuditEvent.workspaceId, workspaceId), eq(financeAuditChange.itemId, "settings"), isNotNull(financeAuditChange.before)))
      .orderBy(asc(financeAuditChange.id)),
  ]);
  const moved = moves.filter((move) => move.before !== move.after);
  const now = settings?.baseCurrency ?? "USD";
  return (eventId: number) => ({
    before: moved.find((move) => move.eventId >= eventId)?.before ?? now,
    after: moved.find((move) => move.eventId > eventId)?.before ?? now,
  });
}

/** Counts of what events changed, by kind of record; payments and lines count as their transaction. */
async function countsOf(eventIds: number[]) {
  const rows = await db
    .select({ eventId: financeAuditChange.eventId, table: financeAuditChange.table, rows: sql<number>`count(*)::int`, items: sql<number>`count(distinct ${financeAuditChange.itemId}) filter (where not ${financeAuditChange.derived})::int` })
    .from(financeAuditChange)
    .where(inArray(financeAuditChange.eventId, eventIds))
    .groupBy(financeAuditChange.eventId, financeAuditChange.table);
  return Map.groupBy(rows, (row) => row.eventId);
}

/** Describes these events, optionally only what they did to certain items. */
async function describe(workspaceId: string, events: Event[], format: Format, itemIds?: string[], perEvent = PER_EVENT): Promise<AuditEvent[]> {
  if (events.length === 0) return [];
  const ids = events.map((event) => event.id);
  const numbered = db.$with("numbered").as(
    db
      .select({ id: financeAuditChange.id, n: sql<number>`row_number() over (partition by ${financeAuditChange.eventId} order by ${financeAuditChange.id})`.as("n") })
      .from(financeAuditChange)
      .where(and(inArray(financeAuditChange.eventId, ids), itemIds ? inArray(financeAuditChange.itemId, itemIds) : undefined)),
  );
  const [rows, counts, base, restored] = await Promise.all([
    db
      .with(numbered)
      .select({ change: financeAuditChange })
      .from(financeAuditChange)
      .innerJoin(numbered, eq(numbered.id, financeAuditChange.id))
      .where(sql`${numbered.n} <= ${perEvent}`)
      .orderBy(asc(financeAuditChange.id)),
    countsOf(ids),
    baseCurrencies(workspaceId),
    restoredEvents(workspaceId, ids),
  ]);
  const byEvent = Map.groupBy(rows.map((row) => row.change), (change) => change.eventId);
  const net = new Map(events.map((event) => [event.id, netChanges<Row>(byEvent.get(event.id) ?? [])]));
  const names = await namesFor(workspaceId, [...net.values()].flat());
  return events.map((event) => {
    const items = describeItems(net.get(event.id)!, names, base(event.id), format);
    const count = counts.get(event.id) ?? [];
    const all = count.reduce((sum, row) => sum + row.rows, 0) <= perEvent;
    return {
      id: event.id,
      at: event.at,
      action: event.action,
      detail: event.detail,
      actorName: event.actorName,
      items,
      total: all || itemIds ? items.filter((item) => !item.derived).length : mainCount(event.action, count),
      restorable: canRestore(event.action) && !restored.has(event.id),
    };
  });
}

/** How many of what a large event is about: the transactions of an import or a renamed payee, not the payees. */
function mainCount(action: AuditAction, counts: { table: string; items: number }[]) {
  const [subject] = action.split(".");
  const tables: readonly string[] = Object.values(auditSubjects).find((one) => (one.actions as readonly string[]).includes(subject))?.tables ?? ["finance_entry"];
  const main = counts.filter((row) => tables.includes(row.table) && row.items > 0).map((row) => row.items);
  return Math.max(0, ...(main.length ? main : counts.map((row) => row.items)));
}

async function restoredEvents(workspaceId: string, ids: number[]) {
  const event = sql<string>`${financeAuditEvent.detail}->>'event'`;
  const rows = await db
    .select({ id: event, by: financeAuditEvent.id })
    .from(financeAuditEvent)
    .where(and(eq(financeAuditEvent.workspaceId, workspaceId), eq(financeAuditEvent.action, "restore"), inArray(event, ids.map(String))));
  return new Map(rows.map((row) => [Number(row.id), row.by]));
}

/* ------------------------------ The log ------------------------------ */

const changeOf = (where: SQL | undefined) =>
  exists(db.select({ one: sql`1` }).from(financeAuditChange).where(and(eq(financeAuditChange.eventId, financeAuditEvent.id), where)));

async function conditions(workspaceId: string, { q, who, type, action, from, to, item }: AuditFilterParams, timeZone: string) {
  const subject = type && auditSubjects[type];
  const actions = Object.keys(auditActions) as AuditAction[];
  const inType = subject && actions.filter((name) => (subject.actions as readonly string[]).includes(name.split(".")[0]));
  const inTables =
    subject && subject.tables.length > 0
      ? changeOf(
          and(
            inArray(financeAuditChange.table, [...subject.tables]),
            type === "account" || type === "category"
              ? sql`coalesce(coalesce(${financeAuditChange.after}, ${financeAuditChange.before})->>'kind', '') ${type === "category" ? sql`in` : sql`not in`} ('income', 'expense')`
              : undefined,
          ),
        )
      : undefined;
  return and(
    eq(financeAuditEvent.workspaceId, workspaceId),
    who ? (who === "none" ? isNull(financeAuditEvent.actorId) : eq(financeAuditEvent.actorId, who)) : undefined,
    action ? inArray(financeAuditEvent.action, actions.filter((name) => auditActions[name].kind === action)) : undefined,
    // A few actions say nothing about what they changed; their records do.
    inType && or(inArray(financeAuditEvent.action, inType), inTables && and(inArray(financeAuditEvent.action, ["restore", "outside", "backup.merge"]), inTables)),
    from ? sql`${financeAuditEvent.at} >= (${from}::date)::timestamp at time zone ${timeZone}` : undefined,
    to ? sql`${financeAuditEvent.at} < (${to}::date + 1)::timestamp at time zone ${timeZone}` : undefined,
    q
      ? or(
          sql`${financeAuditEvent.detail}->>'what' ilike ${likePattern(q)}`,
          changeOf(
            or(
              ilike(financeAuditChange.label, likePattern(q)),
              sql`${financeAuditChange.before}->>'counterparty' ilike ${likePattern(q)}`,
              sql`${financeAuditChange.after}->>'counterparty' ilike ${likePattern(q)}`,
              // What it was called before it was renamed.
              sql`${financeAuditChange.before}->>'name' ilike ${likePattern(q)}`,
            ),
          ),
        )
      : undefined,
    item ? changeOf(inArray(financeAuditChange.itemId, await relatedItems(workspaceId, item))) : undefined,
  );
}

/** The log, newest first, a page at a time. */
export async function listAudit(workspaceId: string, { page = 1, ...filters }: AuditFilterParams & { page?: number }, timeZone: string, format: Format) {
  const where = await conditions(workspaceId, filters, timeZone);
  const [events, [{ total }]] = await Promise.all([
    db.select().from(financeAuditEvent).where(where).orderBy(desc(financeAuditEvent.id)).limit(PAGE).offset((page - 1) * PAGE),
    db.select({ total: sql<number>`count(*)::int` }).from(financeAuditEvent).where(where),
  ]);
  const itemIds = filters.item ? await relatedItems(workspaceId, filters.item) : undefined;
  return { events: await describe(workspaceId, events, format, itemIds), page, pages: Math.max(1, Math.ceil(total / PAGE)), total };
}

/** Everything that matches, in full, a batch at a time: for the download. */
export async function* auditBatches(workspaceId: string, filters: AuditFilterParams, timeZone: string) {
  const where = await conditions(workspaceId, filters, timeZone);
  let below: number | undefined;
  while (true) {
    const events = await db
      .select()
      .from(financeAuditEvent)
      .where(and(where, below ? sql`${financeAuditEvent.id} < ${below}` : undefined))
      .orderBy(desc(financeAuditEvent.id))
      .limit(200);
    if (events.length === 0) return;
    // Replacing everything touches every record; the backup file has those.
    const [whole, rest] = [events.filter((event) => event.action === "backup.restore"), events.filter((event) => event.action !== "backup.restore")];
    const described = [...(await describe(workspaceId, rest, standardFormat, undefined, Number.MAX_SAFE_INTEGER)), ...(await describe(workspaceId, whole, standardFormat, undefined, 0))];
    yield described.sort((a, b) => b.id - a.id);
    below = events.at(-1)!.id;
  }
}

/** When the log of these books began. */
export async function auditStart(workspaceId: string) {
  const [first] = await db.select({ at: financeAuditEvent.at }).from(financeAuditEvent).where(eq(financeAuditEvent.workspaceId, workspaceId)).orderBy(asc(financeAuditEvent.id)).limit(1);
  return first?.at;
}

/** Who is in the log, by the name they last had there. */
export async function auditPeople(workspaceId: string) {
  const rows = await db
    .selectDistinctOn([financeAuditEvent.actorId], { id: financeAuditEvent.actorId, name: financeAuditEvent.actorName })
    .from(financeAuditEvent)
    .where(eq(financeAuditEvent.workspaceId, workspaceId))
    .orderBy(financeAuditEvent.actorId, desc(financeAuditEvent.id));
  return rows.map((row) => ({ value: row.id ?? "none", label: row.name ?? "Not known" })).sort((a, b) => a.label.localeCompare(b.label));
}

/* ------------------------------ One event ------------------------------ */

/** An event with everything it changed, its items a page at a time. */
export async function getAuditEvent(workspaceId: string, id: number, page: number, format: Format) {
  const [event] = await db.select().from(financeAuditEvent).where(and(eq(financeAuditEvent.id, id), eq(financeAuditEvent.workspaceId, workspaceId)));
  if (!event) return undefined;
  const restored = (await restoredEvents(workspaceId, [id])).get(id);
  if (event.action === "backup.restore") {
    const totals = await db
      .select({
        table: financeAuditChange.table,
        before: sql<number>`count(distinct ${financeAuditChange.rowId}) filter (where ${financeAuditChange.after} is null)::int`,
        after: sql<number>`count(distinct ${financeAuditChange.rowId}) filter (where ${financeAuditChange.before} is null)::int`,
      })
      .from(financeAuditChange)
      .where(eq(financeAuditChange.eventId, id))
      .groupBy(financeAuditChange.table);
    return { event, items: [], totals, page: 1, pages: 1, total: 0, restored, restorable: false };
  }

  // A bill's own row goes with the lines that point at it.
  const withLines = sql`(${financeAuditChange.table} = 'finance_document' and exists (select 1 from ${financeAuditChange} line where line.event_id = ${id}
    and line.table_name = 'finance_posting' and coalesce(line.after, line.before)->>'document_id' = ${financeAuditChange.rowId}))`;
  const groups = db
    .select({ itemId: financeAuditChange.itemId, derived: sql<boolean>`bool_and(${financeAuditChange.derived})`.as("derived"), first: sql<number>`min(${financeAuditChange.id})`.as("first") })
    .from(financeAuditChange)
    .where(and(eq(financeAuditChange.eventId, id), sql`not ${withLines}`))
    .groupBy(financeAuditChange.itemId);
  const keys = await groups.orderBy(sql`derived, first`);
  const pages = Math.max(1, Math.ceil(keys.length / PAGE));
  const shown = Math.min(page, pages);
  const ids = keys.slice((shown - 1) * PAGE, shown * PAGE).map((key) => key.itemId);
  const lines = ids.length
    ? await db.select().from(financeAuditChange).where(and(eq(financeAuditChange.eventId, id), inArray(financeAuditChange.itemId, ids))).orderBy(asc(financeAuditChange.id))
    : [];
  const documentIds = strings(lines.filter((line) => line.table === "finance_posting").map((line) => (line.after ?? line.before)!.document_id));
  const documents = documentIds.length
    ? await db.select().from(financeAuditChange).where(and(eq(financeAuditChange.eventId, id), eq(financeAuditChange.table, "finance_document"), inArray(financeAuditChange.rowId, documentIds)))
    : [];
  const changes = netChanges<Row>([...lines, ...documents]);
  const [names, base] = await Promise.all([namesFor(workspaceId, changes), baseCurrencies(workspaceId)]);
  const items = describeItems(changes, names, base(id), format);
  return { event, items, totals: undefined, page: shown, pages, total: keys.length, restored, restorable: canRestore(event.action) && !restored };
}

/** Which of these items there still are, to link to. */
export async function existingItems(workspaceId: string, items: AuditItem[]) {
  const of = (...types: AuditItem["type"][]) => items.filter((item) => types.includes(item.type)).map((item) => item.id);
  const find = async (table: typeof financeAccount | typeof financeEntry | typeof financeRecurring | typeof financeTag | typeof financeGoal | typeof financeRule, ids: string[]) =>
    ids.length ? db.select({ id: table.id }).from(table).where(and(eq(table.workspaceId, workspaceId), inArray(table.id, ids))) : [];
  const found = await Promise.all([
    find(financeEntry, of("transaction")),
    find(financeAccount, of("account", "category")),
    find(financeRecurring, of("recurring")),
    find(financeTag, of("tag")),
    find(financeGoal, of("goal")),
  ]);
  return new Set(found.flat().map((row) => row.id));
}

/** What an item is called, now or when the log last saw it. */
export async function auditItemName(workspaceId: string, id: string) {
  const [last] = await db
    .select({ label: financeAuditChange.label })
    .from(financeAuditChange)
    .innerJoin(financeAuditEvent, eq(financeAuditEvent.id, financeAuditChange.eventId))
    .where(and(eq(financeAuditEvent.workspaceId, workspaceId), eq(financeAuditChange.itemId, id), notInArray(financeAuditChange.table, ["finance_posting", "finance_entry_tag", "finance_attachment"])))
    .orderBy(desc(financeAuditChange.id))
    .limit(1);
  if (last?.label) return last.label;
  const named = await namesFor(workspaceId, [{ table: "finance_entry", rowId: id, itemId: id, label: null, derived: false, before: { account_id: id, tag_id: id, recurring_id: id }, after: null }]);
  if (named.accounts.has(id) || named.entries.has(id) || named.others.has(id)) return named.accounts.get(id)?.name ?? named.entries.get(id)?.description ?? named.others.get(id);
  const [goal] = await db.select({ name: financeGoal.name }).from(financeGoal).where(and(eq(financeGoal.workspaceId, workspaceId), eq(financeGoal.id, id)));
  const [rule] = await db.select({ name: financeRule.match }).from(financeRule).where(and(eq(financeRule.workspaceId, workspaceId), eq(financeRule.id, id)));
  return (goal ?? rule)?.name;
}

/* ------------------------------ One item's history ------------------------------ */

/** An item with what is shown inside it: a bill's own row and its payments, also those undone since. */
export async function relatedItems(workspaceId: string, id: string): Promise<string[]> {
  const document = sql<string | null>`coalesce(${financeAuditChange.after}, ${financeAuditChange.before}) ->> 'document_id'`;
  /** Lines in the log that match, by transaction and by the bill they are of. */
  const logged = (where: SQL | undefined) =>
    db
      .selectDistinct({ entryId: financeAuditChange.itemId, documentId: document })
      .from(financeAuditChange)
      .innerJoin(financeAuditEvent, eq(financeAuditEvent.id, financeAuditChange.eventId))
      .where(and(eq(financeAuditEvent.workspaceId, workspaceId), eq(financeAuditChange.table, "finance_posting"), where));
  const current = (where: SQL | undefined) =>
    db.selectDistinct({ entryId: financePosting.entryId, documentId: financePosting.documentId }).from(financePosting).where(and(eq(financePosting.workspaceId, workspaceId), where));

  const own = (await Promise.all([current(eq(financePosting.entryId, id)), logged(eq(financeAuditChange.itemId, id))])).flat();
  const documentIds = strings(own.map((line) => line.documentId));
  if (documentIds.length === 0) return [id];
  const lines = (await Promise.all([current(inArray(financePosting.documentId, documentIds)), logged(inArray(document, documentIds))])).flat();
  return strings([id, ...documentIds, ...lines.map((line) => line.entryId)]);
}

/** What happened to one item, newest first. */
export async function itemHistory(workspaceId: string, id: string, format: Format, limit = 20) {
  const ids = await relatedItems(workspaceId, id);
  const events = await db
    .select()
    .from(financeAuditEvent)
    .where(and(eq(financeAuditEvent.workspaceId, workspaceId), changeOf(inArray(financeAuditChange.itemId, ids))))
    .orderBy(desc(financeAuditEvent.id))
    .limit(limit + 1);
  const described = await describe(workspaceId, events, format, ids);
  return { events: described.slice(0, limit), more: events.length > limit };
}
