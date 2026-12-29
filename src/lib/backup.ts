/**
 * What a backup file holds, and the checks a file must pass before any of it is written. The file
 * comes from the person's own computer, so nothing in it is taken on trust.
 */
import { z } from "zod";

import { accountKind, documentKind, entryKind, flowType, frequency } from "@/db/schema/ledger";
import { accountKinds, sameName } from "@/lib/accounts";
import { isPicture } from "@/lib/payee-picture";
import { ownWebsite } from "@/lib/payees";
import { detailKeys } from "@/lib/account-details";
import { isCurrency, toUnits } from "@/lib/money";
import { tagColorKeys } from "@/lib/tags";
import { workspaceColorKeys } from "@/lib/workspaces";

export const BACKUP_VERSION = 1;
export const BACKUP_FILE = "finance-backup.json";
/** The most a backup may be. Larger than this isn't made either, so every backup can be restored. */
export const BACKUP_MAX_BYTES = 2 * 1024 * 1024 * 1024;
/** What the receipts in one may add up to: what is left after the data. */
export const RECEIPTS_MAX_BYTES = BACKUP_MAX_BYTES - 200 * 1024 * 1024;

const id = z.string().min(1).max(64);
const text = (max = 500) => z.string().max(max);
const date = z.iso.date();
const currency = z.string().refine(isCurrency, "unknown currency");
const amount = z.string().regex(/^-?\d{1,16}(\.\d{1,4})?$/);
const positive = z.string().regex(/^\d{1,16}(\.\d{1,4})?$/).refine((v) => /[1-9]/.test(v), "must be above zero");
const rate = z.string().regex(/^\d{1,14}(\.\d{1,20})?$/).refine((v) => /[1-9]/.test(v), "must be above zero");
const time = z.coerce.date();
const stamps = { createdAt: time, updatedAt: time };
const rows = <T extends z.ZodType>(row: T, max = 1_000_000) => z.array(row).max(max);

const timeZone = z.string().refine((zone) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}, "unknown time zone");

export const backupSchema = z.object({
  app: z.literal("finance"),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.iso.datetime(),
  settings: z.object({
    baseCurrency: currency,
    timeZone,
    noticeDays: z.number().int().min(1).max(60),
    noticeIncome: z.boolean(),
    noticeOff: z.array(z.string().max(40)).max(20).default([]),
    workspaceName: text(120).nullable(),
    // Backups from before a workspace had them don't.
    workspaceColor: z.enum(workspaceColorKeys).nullable().default(null),
    workspacePicture: z.string().refine(isPicture).nullable().default(null),
  }),
  accounts: rows(
    z.object({
      id,
      name: text(200).min(1),
      kind: z.enum(accountKind.enumValues),
      icon: text(16).nullable(),
      color: z.number().int().min(1).max(50).nullable(),
      currency: currency.nullable(),
      system: z.boolean(),
      statedBalance: amount.nullable(),
      balanceDate: date.nullable(),
      details: z.partialRecord(z.enum(detailKeys), text(1000)).nullable(),
      archivedAt: time.nullable(),
      ...stamps,
    }),
    2000,
  ),
  // Absent from backups made before payees could be added by hand.
  payees: rows(
    z.object({
      name: text(120).min(1),
      kind: z.enum(["shop", "company", "person"]).nullable().default(null),
      categoryId: id.nullable().default(null),
      accountId: id.nullable().default(null),
      aliases: z.array(text(120).min(1)).max(1000).default([]),
      contact: text(200).nullable().default(null),
      website: text(200).nullable().default(null),
      bank: text(120).nullable().default(null),
      accountNumber: text(60).nullable().default(null),
      notes: text(2000).nullable().default(null),
      picture: z.string().refine(isPicture).nullable().default(null),
      ...stamps,
    }).transform(ownWebsite),
    20_000,
  ).default([]),
  tags: rows(z.object({ id, name: text(100).min(1), color: z.enum(tagColorKeys), ...stamps }), 2000),
  recurring: rows(
    z.object({
      id,
      type: z.enum(flowType.enumValues),
      name: text(200).min(1),
      description: text().nullable(),
      categoryId: id,
      // Backups from before they could be split don't have it.
      splits: z.array(z.object({ categoryId: id, amount: positive })).min(2).max(20).nullable().default(null),
      accountId: id.nullable(),
      amount: positive,
      currency,
      frequency: z.enum(frequency.enumValues),
      nextDate: date,
      anchorDay: z.number().int().min(1).max(31),
      endDate: date.nullable(),
      ...stamps,
    }),
    5000,
  ),
  documents: rows(
    z.object({
      id,
      kind: z.enum(documentKind.enumValues),
      counterparty: text(200),
      description: text(),
      reference: text(200).nullable(),
      issueDate: date,
      dueDate: date.nullable(),
      currency,
      amount: positive,
      ...stamps,
    }),
  ),
  entries: rows(
    z.object({
      id,
      kind: z.enum(entryKind.enumValues),
      date,
      description: text(),
      counterparty: text(200).nullable(),
      notes: text(5000).nullable(),
      currency,
      recurringId: id.nullable(),
      // Backups from before it was kept don't have it.
      occurrence: date.nullable().default(null),
      refundOfId: id.nullable(),
      feeOfId: id.nullable().default(null),
      inOpening: z.boolean(),
      ...stamps,
    }),
  ),
  postings: rows(
    z.object({ entryId: id, accountId: id, amount, currency, weight: amount, documentId: id.nullable() }),
    3_000_000,
  ),
  reconciliations: rows(z.object({ accountId: id, date, balance: amount, pendingEntryIds: z.array(id).max(5000), createdAt: time }), 20_000),
  files: rows(z.object({ id, name: text(255).min(1), contentType: text(100), createdAt: time }), 100_000),
  attachments: rows(z.object({ entryId: id, fileId: id })),
  entryTags: rows(z.object({ entryId: id, tagId: id })),
  rates: rows(
    z.object({
      currency,
      baseCurrency: currency,
      rate,
      date,
      source: z.enum(["auto", "manual"]),
      buyRate: rate.nullable(),
      endDate: date.nullable(),
      ...stamps,
    }),
  ),
  watched: rows(currency, 500),
  budgets: rows(z.object({ categoryId: id, month: date, amount: positive, ...stamps })),
  goals: rows(
    z.object({
      id,
      name: text(200).min(1),
      targetAmount: positive,
      currency,
      targetDate: date.nullable(),
      accountId: id.nullable(),
      savedAmount: amount.refine((v) => !v.startsWith("-"), "must not be negative"),
      ...stamps,
    }),
    2000,
  ),
  rules: rows(
    z.object({
      match: text(200).min(1),
      type: z.enum(flowType.enumValues),
      amountOver: positive.nullable(),
      categoryId: id.nullable(),
      tagId: id.nullable(),
      payee: text(200).nullable(),
      position: z.number().int(),
      enabled: z.boolean().default(true),
      ...stamps,
    }),
    2000,
  ),
});

export type Backup = z.output<typeof backupSchema>;
export class BackupError extends Error {}

/** Every reference points at something in the file, and the books balance. */
export function checkBackup(data: Backup) {
  const fail = (what: string) => {
    throw new BackupError(`This backup can't be restored: ${what}.`);
  };
  const byId = <T extends { id: string }>(list: T[], what: string) => {
    const map = new Map(list.map((row) => [row.id, row]));
    if (map.size !== list.length) fail(`two ${what} share an id`);
    return map;
  };
  const accounts = byId(data.accounts, "accounts");
  const entries = byId(data.entries, "transactions");
  const documents = byId(data.documents, "bills");
  const recurring = byId(data.recurring, "recurring items");
  const tags = byId(data.tags, "tags");
  const files = byId(data.files, "files");
  const need = (map: Map<string, unknown>, key: string | null, what: string) => {
    if (key !== null && !map.has(key)) fail(`${what} is missing`);
  };

  // Capitals don't make another name, here as in the database.
  const twice = (list: { name: string }[]) => new Set(list.map(({ name }) => name.toLowerCase())).size !== list.length;
  if (data.accounts.some((a, i) => data.accounts.slice(i + 1).some((b) => sameName(a, b)))) fail("two accounts have the same name");
  if (twice(data.tags)) fail("two tags have the same name");
  for (const kind of ["payable", "receivable", "equity"] as const) {
    if (data.accounts.filter((a) => a.kind === kind && a.system).length !== 1) fail(`the ${accountKinds[kind].label} account is missing`);
  }

  const sums = new Map<string, { weight: bigint; lines: number }>();
  for (const posting of data.postings) {
    need(entries, posting.entryId, "a transaction");
    need(accounts, posting.accountId, "an account");
    need(documents, posting.documentId, "a bill");
    const account = accounts.get(posting.accountId)!;
    if (account.currency && account.currency !== posting.currency) fail(`${account.name} has a line in another currency`);
    if (toUnits(posting.amount) === 0n) fail("a line has no amount");
    const sum = sums.get(posting.entryId) ?? { weight: 0n, lines: 0 };
    sums.set(posting.entryId, { weight: sum.weight + toUnits(posting.weight), lines: sum.lines + 1 });
  }
  for (const entry of data.entries) {
    const sum = sums.get(entry.id);
    if (!sum || sum.lines < 2 || sum.weight !== 0n) fail(`the transaction of ${entry.date} “${entry.description.slice(0, 40)}” does not balance`);
    need(recurring, entry.recurringId, "a recurring item");
    need(entries, entry.refundOfId, "a refunded transaction");
    need(entries, entry.feeOfId, "the payment of a card fee");
  }
  for (const row of data.recurring) {
    need(accounts, row.categoryId, "a category");
    for (const line of row.splits ?? []) need(accounts, line.categoryId, "a category");
    if (row.splits && row.splits.reduce((sum, line) => sum + toUnits(line.amount), 0n) !== toUnits(row.amount)) fail(`the split of ${row.name} does not add up`);
    need(accounts, row.accountId, "an account");
  }
  for (const row of data.payees) {
    need(accounts, row.categoryId, "a category");
    need(accounts, row.accountId, "an account");
  }
  for (const row of data.reconciliations) need(accounts, row.accountId, "an account");
  for (const row of data.attachments) {
    need(entries, row.entryId, "a transaction");
    need(files, row.fileId, "a file");
  }
  for (const row of data.entryTags) {
    need(entries, row.entryId, "a transaction");
    need(tags, row.tagId, "a tag");
  }
  for (const row of data.budgets) need(accounts, row.categoryId, "a category");
  for (const row of data.goals) need(accounts, row.accountId, "an account");
  for (const row of data.rules) {
    need(accounts, row.categoryId, "a category");
    need(tags, row.tagId, "a tag");
  }
}

/** Reads the JSON text of a backup, or says what is wrong with it. */
export function parseBackup(json: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new BackupError("That is not a backup file.");
  }
  const head = raw as { app?: unknown; version?: unknown } | null;
  if (head?.app !== "finance") throw new BackupError("That is not a backup made by this app.");
  if (head.version !== BACKUP_VERSION) throw new BackupError("This backup was made by a newer version of the app.");
  const parsed = backupSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new BackupError(`This backup is damaged (${issue.path.join(".")}: ${issue.message}).`);
  }
  checkBackup(parsed.data);
  return parsed.data;
}

/** What merging from a backup can bring in without touching transactions. */
export const setupParts = {
  categories: "Categories",
  payees: "Payees and their defaults",
  tags: "Tags",
  rules: "Rules",
  budgets: "Budgets",
  recurring: "Recurring bills and income",
  goals: "Goals",
} as const;
export type SetupPart = keyof typeof setupParts;
