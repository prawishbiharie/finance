import { accountKinds } from "@/lib/accounts";
import { cardNetworks, detailLabel, type AccountDetails, type DetailKey } from "@/lib/account-details";
import { auditActions, type AuditAction, type AuditChange, type AuditDetail, type AuditRecord } from "@/lib/audit";
import { formatMonth } from "@/lib/dates";
import type { Format } from "@/lib/format";
import { entryKinds } from "@/lib/labels";
import { toUnits } from "@/lib/money";
import { noticeKinds, type NoticeKind } from "@/lib/notices";
import { payeeKinds } from "@/lib/payees";
import { frequencies } from "@/lib/recurring";
import type { SplitLine } from "@/lib/splits";
import { tagColors } from "@/lib/tags";
import { roles, workspaceColors, type MemberRole, type WorkspaceColor } from "@/lib/workspaces";
import type { AccountKind, EntryKind, Frequency } from "@/db/schema/ledger";

/**
 * Turns the rows of the audit log into what a person did: one transaction with its amount,
 * category and account, instead of an entry with its postings. Safe to import anywhere.
 */

/** What rows point at, by id: as it is now, or as it last was. */
export type AuditNames = {
  accounts: Map<string, { name: string; kind: AccountKind; currency: string | null }>;
  entries: Map<string, { kind: EntryKind; description: string; date: string }>;
  /** Tags, recurring items and the like. */
  others: Map<string, string>;
  /** The transaction a bill or invoice belongs to. */
  documents: Map<string, string>;
};

/** Budgets and rule amounts are in the base currency, as it was before and after the event. */
export type AuditBase = { before: string; after: string };

export const itemTypes = {
  transaction: { label: "Transaction", many: "transactions" },
  account: { label: "Account", many: "accounts" },
  category: { label: "Category", many: "categories" },
  recurring: { label: "Recurring item", many: "recurring items" },
  payee: { label: "Payee", many: "payees" },
  tag: { label: "Tag", many: "tags" },
  rule: { label: "Rule", many: "rules" },
  goal: { label: "Goal", many: "goals" },
  rate: { label: "Exchange rate", many: "exchange rates" },
  settings: { label: "Settings", many: "settings" },
  member: { label: "Member", many: "members" },
} as const;
export type ItemType = keyof typeof itemTypes;

/** One thing that was changed: a missing `before` means it was not there yet, a missing `after` that it is gone. */
export type AuditLine = { label: string; before?: string; after?: string };
export type AuditItem = {
  id: string;
  type: ItemType;
  name: string;
  /** A transaction's own date: many have the same name. */
  date?: string;
  what: "added" | "changed" | "deleted";
  lines: AuditLine[];
  /** Its amount, for a one-line summary. */
  figure?: string;
  /** Followed from the change itself. */
  derived: boolean;
};

type Context = { names: AuditNames; base: AuditBase; format: Format };
type Side = "before" | "after";
type Reading = (value: unknown, record: AuditRecord, context: Context, side: Side) => string | undefined;

const UNKNOWN = "something deleted since";

const text: Reading = (value) => String(value);
const day: Reading = (value, _record, { format }) => format.date(String(value));
const yes: Reading = (value) => (value === true || value === "true" ? "Yes" : "No");
const set: Reading = () => "Yes";
const moneyIn = (column: string): Reading => (value, record, { format }) => format.money(String(value), String(record[column]));
const baseMoney: Reading = (value, _record, { base, format }, side) => format.money(String(value), base[side]);
const account: Reading = (value, _record, { names }) => names.accounts.get(String(value))?.name ?? UNKNOWN;
const other: Reading = (value, _record, { names }) => names.others.get(String(value)) ?? UNKNOWN;
const entryName: Reading = (value, _record, { names }) => names.entries.get(String(value))?.description ?? UNKNOWN;
const oneOf = (labels: Record<string, { label: string } | string>): Reading => (value) => {
  const found = labels[String(value)];
  return typeof found === "string" ? found : (found?.label ?? String(value));
};
/** Enough to tell which one it is. */
const shortened = (value: unknown) => `•• ${String(value).replace(/[^\p{L}\p{N}]/gu, "").slice(-4)}`;
/** What was owed on a card or loan reads as a plain amount, as everywhere else. */
const accountMoney = (value: unknown, kind: AccountKind, currency: string, format: Format) =>
  format.money(accountKinds[kind].type === "liability" ? -toUnits(String(value)) : toUnits(String(value)), currency);
/** "3.5" for "3.50000000000000000000". */
const trimmed = (value: unknown) => String(value).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
const rate: Reading = (value, record, { format }) => `1 ${record.currency} = ${format.decimal(trimmed(value))} ${record.base_currency}`;

type Field = { label: string; read: Reading; /** Only worth saying when it changes. */ changes?: boolean } | null;
const field = (label: string, read: Reading, changes = false): Field => ({ label, read, changes });

/**
 * How each column reads. `null` ones are left out: they say nothing to a person, or are said by
 * another line. Every column of every logged table is here, which a test checks.
 */
export const auditFields: Record<string, Record<string, Field>> = {
  finance_entry: {
    id: null,
    kind: field("Type", oneOf(entryKinds)),
    date: field("Date", day),
    description: field("Description", text),
    counterparty: field("Payee", text),
    notes: field("Notes", text),
    currency: null,
    recurring_id: field("Recurring item", other),
    occurrence: null,
    refund_of_id: field("Refund of", entryName),
    fee_of_id: field("Card fee on", entryName),
    in_opening: field("Part of the opening balance", yes, true),
    created_at: null,
  },
  // Said by the transaction it belongs to, see `transactionLines`.
  finance_posting: { id: null, entry_id: null, account_id: null, amount: null, currency: null, weight: null, document_id: null },
  finance_entry_tag: { entry_id: null, tag_id: null },
  finance_attachment: { entry_id: null, file_id: null },
  finance_document: {
    id: null,
    kind: null,
    counterparty: null,
    description: null,
    reference: field("Reference", text),
    issue_date: null,
    due_date: field("Due", day),
    currency: null,
    amount: null,
    created_at: null,
  },
  finance_account: {
    id: null,
    name: field("Name", text),
    kind: field("Type", oneOf(accountKinds)),
    type: null,
    icon: field("Icon", text),
    color: field("Colour", (value) => `Colour ${value}`, true),
    currency: field("Currency", text),
    system: null,
    stated_balance: field("Balance given", (value, record, { format }) => accountMoney(value, record.kind as AccountKind, String(record.currency), format)),
    balance_date: field("Balance given for", day),
    details: null,
    archived_at: field("Archived", set),
    created_at: null,
  },
  finance_reconciliation: {
    id: null,
    account_id: null,
    date: null,
    balance: null,
    pending_entry_ids: null,
    created_at: null,
  },
  finance_budget: { category_id: null, month: null, amount: null, created_at: null },
  finance_recurring: {
    id: null,
    type: field("Type", oneOf({ expense: "Expense", income: "Income" })),
    name: field("Name", text),
    description: field("Description", text),
    category_id: field("Category", account),
    splits: field("Split", (value, record, { names, format }) =>
      (value as SplitLine[]).map((line) => `${names.accounts.get(line.categoryId)?.name ?? UNKNOWN} ${format.money(line.amount, String(record.currency))}`).join(", "),
    ),
    account_id: field("Account", account),
    amount: field("Amount", moneyIn("currency")),
    currency: null,
    frequency: field("Repeats", (value) => frequencies[String(value) as Frequency]?.label ?? String(value)),
    next_date: field("Next date", day),
    anchor_day: null,
    end_date: field("Ends", day),
    created_at: null,
  },
  finance_payee: {
    id: null,
    name: field("Name", text),
    kind: field("Kind", oneOf(payeeKinds)),
    category_id: field("Category", account),
    account_id: field("Account", account),
    aliases: field("Other names", (value) => (value as string[]).join(", ") || undefined),
    contact: field("Contact", text),
    website: field("Website", text),
    bank: field("Bank", text),
    account_number: field("Account number", shortened),
    notes: field("Notes", text),
    picture: field("Picture", () => "Set"),
    created_at: null,
  },
  finance_tag: { id: null, name: field("Name", text), color: field("Colour", oneOf(tagColors)), created_at: null },
  finance_goal: {
    id: null,
    name: field("Name", text),
    target_amount: field("Target", moneyIn("currency")),
    currency: null,
    target_date: field("Target date", day),
    account_id: field("Follows", account),
    saved_amount: field("Saved", (value, record, { format }) => (record.account_id ? undefined : format.money(String(value), String(record.currency)))),
    created_at: null,
  },
  finance_rule: {
    id: null,
    match: field("Looks for", text),
    type: field("Type", oneOf({ expense: "Expense", income: "Income" })),
    amount_over: field("Above", baseMoney),
    category_id: field("Category", account),
    tag_id: field("Tag", other),
    payee: field("Payee name", text),
    position: field("Place in the list", text, true),
    enabled: field("On", yes, true),
    created_at: null,
  },
  finance_rate: {
    id: null,
    currency: null,
    base_currency: null,
    rate: field("Rate", rate),
    date: field("From", day),
    source: null,
    buy_rate: field("Buy rate", rate),
    end_date: field("Until", day),
    created_at: null,
  },
  finance_watched_currency: { currency: field("Following", text) },
  finance_workspace: {
    id: null,
    name: field("Workspace name", text),
    base_currency: field("Base currency", text),
    time_zone: field("Time zone", text),
    color: field("Colour", (value) => workspaceColors[value as WorkspaceColor]?.label ?? String(value), true),
    picture: field("Picture", () => "Set"),
    created_at: null,
  },
  finance_member: {
    id: null,
    email: field("Email", text),
    role: field("Role", (value) => roles[value as MemberRole]?.label ?? String(value)),
    member_id: field("Joined", set),
    expires_at: null,
    created_at: null,
  },
};

/** Tables and columns that are gone, for the lines written while they were there. */
const formerFields: typeof auditFields = {
  finance_settings: {
    base_currency: field("Base currency", text),
    time_zone: field("Time zone", text),
    workspace_name: field("Workspace name", text),
    created_at: null,
    notice_days: field("Notify ahead", (value) => `${value} days`, true),
    notice_income: field("Notify about income", yes, true),
    notice_off: field("Notifications off", (value) => (value as NoticeKind[]).map((kind) => noticeKinds[kind]?.label ?? kind).join(", ") || "None", true),
  },
};

/** What the trigger leaves out of every row. */
export const auditLeftOut = ["workspace_id", "user_id", "owner_id", "updated_at", "token"];

/** Lines that differ. For something new or gone, everything it holds. */
function diff(before: Map<string, string>, after: Map<string, string>) {
  return [...new Set([...before.keys(), ...after.keys()])]
    .map((label): AuditLine => ({ label, before: before.get(label), after: after.get(label) }))
    .filter((line) => line.before !== line.after);
}

function values(table: string, record: AuditRecord | null, context: Context, side: Side, whole: boolean) {
  const lines = new Map<string, string>();
  if (!record) return lines;
  for (const [column, shown] of Object.entries({ ...auditFields[table], ...formerFields[table] })) {
    const value = record[column];
    if (!shown || value === null || value === undefined || value === "" || (whole && shown.changes)) continue;
    const formatted = shown.read(value, record, context, side);
    if (formatted !== undefined) lines.set(shown.label, formatted);
  }
  return lines;
}

/** Two account numbers that look the same once shortened. */
const sameEnding = (before: unknown, after: unknown) => Boolean(before && after && before !== after && shortened(before) === shortened(after));
const otherNumber = (label: string, before: unknown): AuditLine => ({ label, before: shortened(before), after: "Another number with the same ending" });

/** What one row says. */
function rowLines(change: AuditChange, context: Context) {
  const { table, before, after } = change;
  const whole = !before || !after;
  const lines = diff(values(table, before, context, "before", whole), values(table, after, context, "after", whole));
  if (table === "finance_payee" && before && after && sameEnding(before.account_number, after.account_number)) lines.push(otherNumber("Account number", before.account_number));
  // Two pictures both read as "Set": say that it is another one.
  if (before?.picture && after?.picture && before.picture !== after.picture) lines.push({ label: "Picture", before: "Set", after: "A new one" });
  return lines;
}

/* ------------------------------ Transactions ------------------------------ */

const absolute = (value: unknown) => String(value).replace(/^-/, "");

/** What a transaction's lines say to a person: how much, on what, from where. */
function postingValues(postings: AuditChange[], kind: EntryKind | undefined, side: Side, { names, format }: Context) {
  const lines = postings.flatMap((change) => {
    const record = change[side];
    if (!record) return [];
    const known = names.accounts.get(String(record.account_id));
    // The name as it was then: the log has it on the line itself, for the account it is on last.
    const labelled = record.account_id === (change.after ?? change.before)!.account_id ? change.label : null;
    return [{ record, name: labelled ?? known?.name ?? UNKNOWN, group: known ? accountKinds[known.kind].group : "money", amount: String(record.amount), weight: String(record.weight) }];
  });
  const values = new Map<string, string>();
  if (lines.length === 0) return values;
  // One side of an entry always weighs what it is; its currency is the entry's.
  const currency = String((lines.find((line) => toUnits(line.amount) === toUnits(line.weight)) ?? lines[0]).record.currency);
  // An opening balance is what the account stood at: overdrawn or owed is a minus, as on the account.
  const opening = kind === "opening" ? lines.find((line) => line.group === "money") : undefined;
  const total = opening ? toUnits(opening.weight) : lines.reduce((sum, line) => (toUnits(line.weight) > 0n ? sum + toUnits(line.weight) : sum), 0n);
  if (lines.length > 1) values.set("Amount", format.money(total, currency));

  const categories = lines.filter((line) => line.group === "category");
  if (categories.length === 1) values.set("Category", categories[0].name);
  else if (categories.length > 1) {
    values.set("Category", categories.map((line) => `${line.name} ${format.money(absolute(line.weight), currency)}`).sort().join(", "));
  }
  for (const line of lines.filter((line) => line.group === "money")) {
    const out = line.amount.startsWith("-");
    const label = kind === "transfer" ? (out ? "From" : "To") : kind === "opening" ? "Account" : kind === "refund" ? "Refunded to" : out ? "Paid from" : "Received in";
    values.set(label, line.name);
    if (line.record.currency !== currency) values.set(kind === "transfer" ? "Arrived" : "Amount on the account", format.money(absolute(line.amount), String(line.record.currency)));
  }
  return values;
}

function transactionItem(id: string, changes: AuditChange[], context: Context): AuditItem {
  const { names } = context;
  const of = (table: string) => changes.filter((change) => change.table === table);
  const [entry] = of("finance_entry");
  const [document] = of("finance_document");
  const postings = of("finance_posting");
  const known = names.entries.get(id);
  const kindOn = (side: Side) => ((entry?.[side] ?? entry?.before ?? entry?.after)?.kind ?? known?.kind) as EntryKind | undefined;
  const whole = Boolean(entry && (!entry.before || !entry.after));
  const on = (side: Side) =>
    new Map([
      ...values("finance_entry", entry?.[side] ?? null, context, side, whole),
      ...postingValues(postings, kindOn(side), side, context),
      ...values("finance_document", document?.[side] ?? null, context, side, whole),
    ]);
  const [before, after] = [on("before"), on("after")];
  const lines = diff(before, after);
  for (const [table, label] of [["finance_entry_tag", "Tag"], ["finance_attachment", "File"]]) {
    for (const change of of(table)) {
      const name = change.label ?? names.others.get(String((change.before ?? change.after)![table === "finance_entry_tag" ? "tag_id" : "file_id"])) ?? UNKNOWN;
      lines.push({ label, ...(change.before ? { before: name } : { after: name }) });
    }
  }
  return {
    id,
    type: "transaction",
    name: String((entry?.after ?? entry?.before)?.description ?? known?.description ?? (document?.after ?? document?.before)?.description ?? "A transaction"),
    date: ((entry?.after ?? entry?.before)?.date as string | undefined) ?? known?.date,
    what: !entry || (entry.before && entry.after) ? "changed" : entry.after ? "added" : "deleted",
    lines,
    figure: whole ? (after.get("Amount") ?? before.get("Amount")) : undefined,
    derived: changes.every((change) => change.derived),
  };
}

/* ------------------------------ Everything else ------------------------------ */

/** A category's budgets and an account's reconciliations read as lines of the account. */
function accountItem(id: string, changes: AuditChange[], context: Context): AuditItem {
  const { names, base, format } = context;
  const known = names.accounts.get(id);
  const row = changes.find((change) => change.table === "finance_account");
  const record = row?.after ?? row?.before;
  const kind = (record?.kind ?? known?.kind ?? "bank") as AccountKind;
  const lines = row ? rowLines(row, context) : [];
  if (row) {
    const [before, after] = (["before", "after"] as const).map((side) => (row[side]?.details ?? {}) as AccountDetails);
    const shown = (details: AccountDetails, key: DetailKey) => {
      const value = details[key];
      if (!value) return undefined;
      if (key === "accountNumber") return shortened(value);
      if (key === "cardNetwork") return cardNetworks.find((network) => network.value === value)?.label ?? value;
      if (key === "endDate") return format.date(value);
      if (key === "cardFee" || key === "interestRate") return `${format.decimal(value)}%`;
      return ["creditLimit", "lowBalance", "originalAmount", "monthlyPayment"].includes(key) ? format.money(value, String(record!.currency)) : value;
    };
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)]) as Set<DetailKey>) {
      if (before[key] === after[key]) continue;
      const label = detailLabel(key, kind).replace(/ \(.*\)$/, "");
      if (key === "accountNumber" && sameEnding(before[key], after[key])) lines.push(otherNumber(label, before[key]));
      else lines.push({ label, before: shown(before, key), after: shown(after, key) });
    }
  }
  for (const { table, before, after } of changes) {
    const either = (after ?? before)!;
    if (table === "finance_budget") {
      lines.push({
        label: `Budget for ${formatMonth(String(either.month))}`,
        before: before ? format.money(String(before.amount), base.before) : undefined,
        after: after ? format.money(String(after.amount), base.after) : undefined,
      });
    } else if (table === "finance_reconciliation") {
      const balance = (check: AuditRecord | null) => (check ? accountMoney(check.balance, kind, known?.currency ?? String(record?.currency), format) : undefined);
      const [was, is] = [balance(before), balance(after)];
      lines.push({ label: `Statement of ${format.date(String(either.date))}`, ...(was === is ? { after: `${is}, checked again` } : { before: was, after: is }) });
    }
  }
  return {
    id,
    type: accountKinds[kind].group === "category" ? "category" : "account",
    name: String(record?.name ?? known?.name ?? changes[0].label ?? UNKNOWN),
    what: !row || (row.before && row.after) ? "changed" : row.after ? "added" : "deleted",
    lines: lines.filter((line) => line.before !== line.after),
    derived: changes.every((change) => change.derived),
  };
}

const simple: Record<string, ItemType> = {
  finance_recurring: "recurring",
  finance_payee: "payee",
  finance_tag: "tag",
  finance_rule: "rule",
  finance_goal: "goal",
  finance_rate: "rate",
  finance_watched_currency: "rate",
  finance_workspace: "settings",
  finance_settings: "settings",
  finance_member: "member",
};

function simpleItem(change: AuditChange, context: Context): AuditItem {
  const { table, before, after, itemId, label, derived } = change;
  const type = simple[table] ?? "settings";
  const amount = table === "finance_recurring" ? "Amount" : table === "finance_goal" ? "Target" : table === "finance_rate" ? "Rate" : undefined;
  const lines = rowLines(change, context);
  const figure = lines.find((line) => line.label === amount);
  return {
    id: itemId,
    type,
    name: type === "settings" ? "Workspace" : String((after ?? before)?.name ?? label ?? itemTypes[type].label),
    what: before && after ? "changed" : after ? "added" : "deleted",
    lines,
    figure: before && after ? undefined : (figure?.after ?? figure?.before),
    derived,
  };
}

/** The items an event changed, in the order they were, from its net changes. */
export function describeItems(changes: AuditChange[], names: AuditNames, base: AuditBase, format: Format): AuditItem[] {
  const context = { names, base, format };
  // A bill's own row belongs to the transaction that made it: the one whose lines point at it.
  const made = new Map<string, string>();
  const kinds = new Map(changes.filter((change) => change.table === "finance_entry").map((change) => [change.rowId, (change.after ?? change.before)!.kind]));
  for (const change of changes) {
    const documentId = change.table === "finance_posting" && (change.after ?? change.before)!.document_id;
    if (documentId && ["payable", "receivable"].includes(String(kinds.get(change.itemId)))) made.set(String(documentId), change.itemId);
  }
  const groups = new Map<string, { id: string; changes: AuditChange[]; build: (id: string, changes: AuditChange[], context: Context) => AuditItem }>();
  for (const change of changes) {
    const { table, itemId } = change;
    const transaction = ["finance_entry", "finance_posting", "finance_entry_tag", "finance_attachment", "finance_document"].includes(table);
    const own = ["finance_account", "finance_budget", "finance_reconciliation"].includes(table);
    const id = table === "finance_document" ? (made.get(itemId) ?? names.documents.get(itemId) ?? itemId) : itemId;
    const key = `${transaction ? "transaction" : own ? "account" : `${table} ${change.rowId}`} ${id}`;
    const group = groups.get(key) ?? { id, changes: [], build: transaction ? transactionItem : own ? accountItem : (_id, [one], context) => simpleItem(one, context) };
    group.changes.push(change);
    groups.set(key, group);
  }
  const items = [...groups.values()].map((group) => group.build(group.id, group.changes, context));
  const shown = items.flatMap((item) => {
    // Nothing changed, such as a line written again as it was.
    if (item.what === "changed") return item.lines.length > 0 ? [item] : [];
    // What it is called is its heading already.
    return [{ ...item, lines: item.lines.filter((line) => !["Name", "Description"].includes(line.label) || (line.after ?? line.before) !== item.name) }];
  });
  return [...shown.filter((item) => !item.derived), ...shown.filter((item) => item.derived)];
}

/* ------------------------------ In one line ------------------------------ */

const LINES = 2;

/** "Amount SRD 100.00 → SRD 120.00", "Notes: Late" or "Tag Trip removed". */
export function lineText({ label, before, after }: AuditLine) {
  if (before !== undefined && after !== undefined) return `${label} ${before} → ${after}`;
  return before === undefined ? `${label}: ${after}` : `${label} ${before} removed`;
}

const countOf = (count: number, type: ItemType, format: Format) =>
  `${format.count(count)} ${count === 1 ? itemTypes[type].label.toLowerCase() : itemTypes[type].many}`;

/** What one item's change comes down to. */
export function itemSummary(item: AuditItem) {
  if (item.what === "changed") {
    const rest = item.lines.length - LINES;
    return [...item.lines.slice(0, LINES).map(lineText), ...(rest > 0 ? [`${rest} more`] : [])].join(" · ");
  }
  const said = (label: string) => item.lines.filter((line) => line.label === label).map((line) => line.after ?? line.before);
  const facts = item.type === "transaction" ? [item.figure, ...said("Category"), ...said("From").map((from) => `${from} → ${said("To")[0]}`)] : [item.figure, ...said("Type")];
  return facts.filter(Boolean).join(" · ");
}

type Said = { action: AuditAction; detail: AuditDetail | null; items: AuditItem[]; total: number };

/** What the first part of an action is about, when it is not a transaction. */
const aboutType: Partial<Record<string, ItemType>> = { reconciliation: "account", budget: "category", currency: "rate", member: "member" };

/** Actions whose title says all there is to it. */
const saidByTitle: AuditAction[] = ["rule.on", "rule.off", "account.archive", "account.unarchive", "category.archive", "category.unarchive"];

/** What happened to every one of several items: "Tag: Family", "Category: Groceries". */
function sharedLine(items: AuditItem[]) {
  if (items.some((item) => item.what !== "changed")) return undefined;
  const same = (one: AuditLine, other: AuditLine) => one.label === other.label && one.after === other.after && (one.after !== undefined || one.before === other.before);
  const line = items[0].lines.find((one) => items.every((item) => item.lines.some((other) => same(one, other))));
  return line && lineText({ ...line, before: line.after === undefined ? line.before : undefined });
}

export function eventTitle({ action, total }: Pick<Said, "action" | "total">) {
  const said: { label: string; many?: string } = auditActions[action];
  return total > 1 && said.many ? said.many : said.label;
}

/** An event as a list shows it: what it was about, and what happened to it. */
export function eventSummary({ action, detail, items, total }: Said, format: Format): { name?: string; text: string } {
  if (action === "export") return { name: detail?.what, text: detail?.format ?? "" };
  if (action.startsWith("access.")) return { text: [detail?.device, detail?.ip, detail?.more && "later ones this hour aren’t listed"].filter(Boolean).join(" · ") };
  if (action === "member.owner") return { name: detail?.what, text: "" };
  if (action === "backup.restore") return { text: "Everything there was, by what is in the backup" };
  const own = items.filter((item) => !item.derived);
  const [subject] = action.split(".");
  const type = subject in itemTypes ? (subject as ItemType) : (aboutType[subject] ?? own[0]?.type ?? "transaction");
  const about = own.filter((item) => item.type === type);
  // Its own words say it best: "Shop → Shop Centre", the account of an import.
  if (detail?.what && action !== "restore") return { name: detail.what, text: total > 0 ? countOf(total, action === "budget.copy" ? "category" : "transaction", format) : "" };
  if (about.length === 1 && total === own.length) {
    const others = own.filter((item) => item !== about[0]);
    const also = others.length > 0 && others.every((item) => item.type === others[0].type) ? countOf(others.length, others[0].type, format) : others.length > 0 ? `${others.length} other changes` : "";
    return { name: about[0].name, text: saidByTitle.includes(action) ? "" : [itemSummary(about[0]), also && `with ${also}`].filter(Boolean).join(" · ") };
  }
  if (own.length === 0) return items.length > 0 ? { name: items[0].name, text: itemSummary(items[0]) } : { text: "" };
  const listed = about.length > 0 ? about : own;
  const names = [...new Set(listed.map((item) => item.name))];
  const more = names.length > 3 || own.length < total;
  return { name: countOf(total, listed[0].type, format), text: [sharedLine(listed), `${names.slice(0, 3).join(", ")}${more ? " and more" : ""}`].filter(Boolean).join(" · ") };
}
