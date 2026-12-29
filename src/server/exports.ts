import "server-only";

import { and, asc, eq, gte, lte } from "drizzle-orm";

import { db } from "@/db";
import { financeAccount, financeEntry, financePosting } from "@/db/schema";
import { accountKinds, displayName } from "@/lib/accounts";
import { eventTitle, itemTypes } from "@/lib/audit-describe";
import type { AuditFilterParams } from "@/lib/audit-filters";
import { csvResponse, plainAmount, toCsv, type CsvCell } from "@/lib/csv";
import { formatTime, today, type IsoDate } from "@/lib/dates";
import type { EntryFilterParams } from "@/lib/entry-filters";
import { documentStatuses, entryKinds } from "@/lib/labels";
import { toUnits } from "@/lib/money";
import { rateLimitResponse } from "@/lib/rate-limit";
import { toXlsx, type Table } from "@/lib/xlsx";
import { logEvent } from "@/server/audit";
import { collectBackup } from "@/server/backup";
import { auditBatches, balancesAt, exportEntries, listAccounts } from "@/server/queries";
import { openFor } from "@/server/open-for";
import { getSettings } from "@/server/service";

/**
 * The checks every download makes: the limit, a session and a workspace that is open. `log` puts it in
 * the audit log; call it once the request turned out to be a good one.
 */
export async function exportRequest(request: Request) {
  const limited = await rateLimitResponse(request, "export", { limit: 20, windowMs: 60_000 });
  if (limited) return { error: limited };
  const open = await openFor(request, "viewer", "Sign in to download your data.");
  if ("error" in open) return open;
  const { workspaceId, person } = open;
  const settings = (await getSettings(workspaceId))!;
  const log = (what: string, format: string) => logEvent(workspaceId, person, "export", { what, format });
  return { workspaceId, settings, day: today(settings.timeZone), params: new URL(request.url).searchParams, log };
}

export function download(body: string | Uint8Array<ArrayBuffer> | ReadableStream<Uint8Array>, filename: string, type: string) {
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

export const xlsxDownload = (tables: Table[], name: string) =>
  download(new Uint8Array(toXlsx(tables)), `${name}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

/** What a format is called in the audit log. */
export const formatName = (format: string | null) => ({ xlsx: "Excel", json: "JSON", qif: "QIF" })[format ?? ""] ?? "CSV";

/** One table as `?format=` asks: CSV (the default), Excel or JSON. */
export function tableDownload(format: string | null, table: Table, name: string) {
  if (format === "xlsx") return xlsxDownload([table], name);
  if (format === "json") {
    const [header, ...rows] = table.rows;
    const list = rows.map((row) => Object.fromEntries(header.map((key, i) => [String(key), row[i] ?? null])));
    return download(JSON.stringify(list, null, 2), `${name}.json`, "application/json; charset=utf-8");
  }
  return csvResponse(toCsv(table.rows), `${name}.csv`);
}

/** Money in is positive, money out negative, transfers unsigned; an opening balance overdrawn or owed is negative. A bill or invoice is one row. */
export async function transactionsTable(workspaceId: string, filters: Omit<EntryFilterParams, "page">, day: IsoDate): Promise<Table> {
  const rows: CsvCell[][] = [
    ["Date", "Description", "Payee", "Type", "Amount", "Currency", "From", "To", "Status", "Paid on", "Tags", "Notes", "Attachments"],
  ];
  for (const entry of await exportEntries(workspaceId, filters, day)) {
    const flow = entryKinds[entry.kind].flow;
    // Of a split, only what is on the category exported.
    const total = entry.part?.total ?? entry.total;
    const only = (names: string[]) => (entry.part && names.includes(entry.part.name) ? [entry.part.name] : names);
    const sides = { from: only(entry.from), to: only(entry.to) };
    rows.push([
      entry.date,
      entry.description,
      entry.counterparty,
      entryKinds[entry.kind].label,
      plainAmount(flow === "out" ? -total : total, entry.currency),
      entry.currency,
      sides.from.join("; "),
      sides.to.join("; "),
      // Bills and invoices only: paid, partly paid, open or overdue, and when last paid.
      entry.bill ? documentStatuses[entry.bill.status].label : "",
      entry.bill?.settledOn ?? "",
      entry.tags.map((tag) => tag.name).join("; "),
      entry.notes,
      entry.files,
    ]);
  }
  return { name: "Transactions", rows, numbers: [4, 12], dates: [0, 9] };
}

/** The audit log, a row for everything that changed about an item, newest first. */
export async function auditTable(workspaceId: string, filters: AuditFilterParams, timeZone: string): Promise<Table> {
  const rows: CsvCell[][] = [["Date", "Time", "Who", "Action", "Type", "Name", "Its date", "What", "Before", "After", "Details"]];
  for await (const events of auditBatches(workspaceId, filters, timeZone)) {
    for (const event of events) {
      const start = [today(timeZone, event.at), formatTime(event.at, timeZone), event.actorName ?? "Not known", eventTitle(event)];
      const details = [event.detail?.what, event.detail?.format, event.detail?.device].filter(Boolean).join(", ");
      if (event.items.length === 0) rows.push([...start, "", "", "", "", "", "", details]);
      for (const item of event.items) {
        const lines = item.lines.length > 0 ? item.lines : [{ label: "", before: undefined, after: undefined }];
        for (const line of lines) rows.push([...start, itemTypes[item.type].label, item.name, item.date, line.label, line.before, line.after, details]);
      }
    }
  }
  return { name: "Audit log", rows, dates: [0, 6] };
}

/** What you have and owe at the end of a day: one row per account and currency. Owed is a minus, as in the app, so the column adds up. */
export async function balancesTable(workspaceId: string, day: IsoDate, baseCurrency: string): Promise<Table> {
  // Money accounts plus open bills and invoices (not categories or equity).
  const accounts = (await listAccounts(workspaceId, { includeArchived: true })).filter((a) => a.type === "asset" || a.type === "liability");
  const balances = await balancesAt(workspaceId, day, accounts);
  const rows: CsvCell[][] = [["Date", "Account", "Type", "Currency", "Balance", "Archived"]];
  for (const account of accounts) {
    const amounts = balances.get(account.id) ?? new Map<string, bigint>();
    const entries = amounts.size ? [...amounts] : [[account.currency ?? baseCurrency, 0n] as const];
    for (const [currency, balance] of entries) {
      const units = account.type === "liability" ? -balance : balance;
      rows.push([day, account.name, accountKinds[account.kind].label, currency, plainAmount(units, currency), account.archivedAt ? "Yes" : "No"]);
    }
  }
  return { name: "Balances", rows, numbers: [4], dates: [0] };
}

export const workbookSheets = ["transactions", "balances", "categories", "budgets", "recurring", "goals"] as const;
export type WorkbookSheet = (typeof workbookSheets)[number];

/** The chosen lists, each on its own sheet. */
export async function workbook(workspaceId: string, sheets: WorkbookSheet[], day: IsoDate, baseCurrency: string) {
  const { data } = await collectBackup(workspaceId);
  const name = (id: string | null) => {
    const account = data.accounts.find((a) => a.id === id);
    return account ? displayName(account, data.accounts) : "";
  };
  const plain = (value: string, currency: string) => plainAmount(toUnits(value), currency);
  const tables: Record<WorkbookSheet, () => Table | Promise<Table>> = {
    transactions: () => transactionsTable(workspaceId, {}, day),
    balances: () => balancesTable(workspaceId, day, baseCurrency),
    categories: () => ({
      name: "Categories",
      rows: [
        ["Category", "Type", "Archived"],
        ...data.accounts.filter((a) => accountKinds[a.kind].group === "category").map((a) => [a.name, accountKinds[a.kind].label, a.archivedAt ? "Yes" : "No"]),
      ],
    }),
    budgets: () => ({
      name: "Budgets",
      rows: [["Month", "Category", "Planned", "Currency"], ...data.budgets.map((b) => [b.month, name(b.categoryId), plain(b.amount, baseCurrency), baseCurrency])],
      numbers: [2],
      dates: [0],
    }),
    recurring: () => ({
      name: "Recurring",
      rows: [
        ["Name", "Type", "Amount", "Currency", "Repeats", "Next date", "Ends", "Category", "Account"],
        ...data.recurring.map((r) => [r.name, r.type, plain(r.amount, r.currency), r.currency, r.frequency.replace("_", " "), r.nextDate, r.endDate, r.splits?.map((line) => name(line.categoryId)).join(", ") ?? name(r.categoryId), name(r.accountId)]),
      ],
      numbers: [2],
      dates: [5, 6],
    }),
    goals: () => ({
      name: "Goals",
      rows: [
        ["Goal", "Target", "Currency", "By", "Account", "Saved"],
        ...data.goals.map((g) => [g.name, plain(g.targetAmount, g.currency), g.currency, g.targetDate, name(g.accountId), g.accountId ? "" : plain(g.savedAmount, g.currency)]),
      ],
      numbers: [1, 5],
      dates: [3],
    }),
  };
  return Promise.all(sheets.map((sheet) => tables[sheet]()));
}

/**
 * QIF, which most accounting programs read: each money account's own lines, signed as its bank
 * would, with the category or the other account beside them.
 */
export async function toQif(workspaceId: string, { from, to, accountId }: EntryFilterParams) {
  const accounts = await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, workspaceId));
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const lines = await db
    .select({ posting: financePosting, entry: financeEntry })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(and(eq(financePosting.workspaceId, workspaceId), from ? gte(financeEntry.date, from) : undefined, to ? lte(financeEntry.date, to) : undefined))
    .orderBy(asc(financeEntry.date), asc(financeEntry.createdAt));
  const entries = new Map<string, typeof lines>();
  for (const line of lines) entries.set(line.entry.id, [...(entries.get(line.entry.id) ?? []), line]);

  const one = (text: string) => text.replace(/\s+/g, " ").trim();
  const label = (id: string) => {
    const account = byId.get(id)!;
    return accountKinds[account.kind].group === "money" ? `[${one(displayName(account, accounts))}]` : one(account.name);
  };
  const out: string[] = [];
  for (const account of accounts) {
    // A category or account filter means the transactions that touch it.
    if (accountKinds[account.kind].group !== "money" || !account.currency) continue;
    const type = account.kind === "card" ? "CCard" : account.kind === "cash" ? "Cash" : account.type === "liability" ? "Oth L" : "Bank";
    const records: string[] = [];
    for (const group of entries.values()) {
      const own = group.find((l) => l.posting.accountId === account.id);
      if (!own || (accountId && !group.some((l) => l.posting.accountId === accountId))) continue;
      const others = group.filter((l) => l !== own);
      const [year, month, day] = own.entry.date.split("-");
      records.push(`D${month}/${day}/${year}`, `T${plainAmount(toUnits(own.posting.amount), account.currency)}`);
      if (own.entry.counterparty) records.push(`P${one(own.entry.counterparty)}`);
      records.push(`M${one(own.entry.description)}`, `L${label(others[0].posting.accountId)}`);
      if (others.length > 1 && own.entry.currency === account.currency) {
        for (const other of others) {
          records.push(`S${label(other.posting.accountId)}`, `$${plainAmount(-toUnits(other.posting.weight), account.currency)}`);
        }
      }
      records.push("^");
    }
    if (records.length) out.push("!Account", `N${one(displayName(account, accounts))}`, `T${type}`, "^", `!Type:${type}`, ...records);
  }
  return out.join("\r\n") + "\r\n";
}
