import "server-only";

import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";

import { db } from "@/db";
import {
  financeAccount,
  financeAttachment,
  financeAuditChange,
  financeAuditEvent,
  financeBudget,
  financeDocument,
  financeEntry,
  financeEntryTag,
  financeFile,
  financeGoal,
  financePayee,
  financePosting,
  financeRate,
  financeReconciliation,
  financeRecurring,
  financeRule,
  financeNoticeSettings,
  financeTag,
  financeWatchedCurrency,
  financeWorkspace,
} from "@/db/schema";
import { accountKinds } from "@/lib/accounts";
import { BACKUP_FILE, BACKUP_VERSION, BackupError, parseBackup, type Backup, type SetupPart } from "@/lib/backup";
import { matchesType } from "@/lib/file-types";
import { uploadRules } from "@/lib/files";
import { logger } from "@/lib/logger";
import { defaultNoticeSettings } from "@/lib/notices";
import { openZip, type Source, type ZipFile } from "@/lib/zip";
import { change, type Tx } from "@/server/audit";
import { filePrefix } from "@/server/files";
import { enqueue } from "@/server/jobs";
import { bucket, getObject, putObject, storageEnabled } from "@/server/s3";
import { getSettings } from "@/server/service/settings";
import { mergeParts, ownRows, type Owned } from "@/server/setup-parts";

/** The most the data in a backup may unpack to; receipts are read one at a time. */
const DATA_MAX_BYTES = 300 * 1024 * 1024;

/** The receipts in a backup, by the file's id there. */
export type Receipts = { has: (id: string) => boolean; get: (id: string) => Uint8Array | undefined | Promise<Uint8Array | undefined> };

/** Everything the books hold, read in one snapshot so the parts agree with each other. */
export async function collectBackup(workspaceId: string) {
  return db.transaction(
    async (tx) => {
      const own = <T extends Owned>(table: T) => ownRows(tx, table, workspaceId);
      const [workspace] = await tx.select().from(financeWorkspace).where(eq(financeWorkspace.id, workspaceId));
      if (!workspace) throw new BackupError("Finance is not set up yet.");
      const { baseCurrency, timeZone, name: workspaceName, color: workspaceColor, picture: workspacePicture, ownerId } = workspace;
      // The owner's own choices, so a backup put back on a new installation brings those too.
      const [{ noticeDays, noticeIncome, noticeOff } = defaultNoticeSettings] = await tx.select().from(financeNoticeSettings).where(eq(financeNoticeSettings.userId, ownerId));
      const entries = (
        await tx.select().from(financeEntry).where(eq(financeEntry.workspaceId, workspaceId)).orderBy(asc(financeEntry.date), asc(financeEntry.createdAt))
      ).map((row) => ({ ...row, workspaceId: undefined }));
      const attachments = await tx
        .select({ entryId: financeAttachment.entryId, fileId: financeAttachment.fileId })
        .from(financeAttachment)
        .innerJoin(financeEntry, eq(financeEntry.id, financeAttachment.entryId))
        .where(eq(financeEntry.workspaceId, workspaceId));
      const entryTags = await tx
        .select({ entryId: financeEntryTag.entryId, tagId: financeEntryTag.tagId })
        .from(financeEntryTag)
        .innerJoin(financeEntry, eq(financeEntry.id, financeEntryTag.entryId))
        .where(eq(financeEntry.workspaceId, workspaceId));
      const attached = new Set(attachments.map((row) => row.fileId));
      const stored = (await own(financeFile)).filter((file) => attached.has(file.id));
      return {
        data: {
          app: "finance" as const,
          version: BACKUP_VERSION,
          exportedAt: new Date().toISOString(),
          settings: { baseCurrency, timeZone, workspaceName, workspaceColor, workspacePicture, noticeDays, noticeIncome, noticeOff },
          accounts: await own(financeAccount),
          payees: await own(financePayee),
          tags: await own(financeTag),
          recurring: await own(financeRecurring),
          documents: await own(financeDocument),
          entries,
          postings: await own(financePosting),
          reconciliations: await own(financeReconciliation),
          files: stored.map(({ id, name, contentType, createdAt }) => ({ id, name, contentType, createdAt })),
          attachments,
          entryTags,
          rates: await own(financeRate),
          watched: (await own(financeWatchedCurrency)).map((row) => row.currency),
          budgets: await own(financeBudget),
          goals: await own(financeGoal),
          rules: await own(financeRule),
        },
        stored,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/** How many receipts there are and how much space they take. */
export async function receiptsSize(workspaceId: string) {
  const [row] = await db
    .select({ files: sql<number>`count(*)::int`, bytes: sql<string>`coalesce(sum(${financeFile.size}), 0)` })
    .from(financeFile)
    .where(and(eq(financeFile.workspaceId, workspaceId), isNull(financeFile.deletedAt)));
  return { files: row.files, bytes: Number(row.bytes) };
}

/**
 * The backup's JSON and, when asked for, the receipts, read one at a time as they are zipped. A
 * receipt that can't be read is left out.
 */
export async function backupFiles(workspaceId: string, { receipts = true } = {}) {
  const { data, stored } = await collectBackup(workspaceId);
  async function* files(): AsyncGenerator<ZipFile> {
    yield { name: BACKUP_FILE, data: Buffer.from(JSON.stringify(data)) };
    if (!storageEnabled || !receipts) return;
    for (const file of stored) {
      let bytes: Uint8Array;
      try {
        const { body } = await getObject(file.bucket, file.key);
        bytes = new Uint8Array(await new Response(body).arrayBuffer());
      } catch (error) {
        logger.error({ err: error, fileId: file.id }, "receipt left out of backup");
        continue;
      }
      yield { name: `receipts/${file.id}`, data: bytes };
    }
  }
  return { data, files };
}

/** An uploaded `.zip` or `.json` backup, checked. Its receipts stay in the file until asked for. */
export async function readBackup(source: Source): Promise<{ backup: Backup; receipts: Receipts }> {
  const start = await source.read(0, 2);
  if (start[0] !== 0x50 || start[1] !== 0x4b) {
    if (source.size > DATA_MAX_BYTES) throw new BackupError("That file is not a backup made by this app.");
    return { backup: parseBackup((await source.read(0, source.size)).toString("utf8")), receipts: new Map() };
  }
  let json: Buffer | undefined;
  let archive: Awaited<ReturnType<typeof openZip>>;
  try {
    archive = await openZip(source);
    json = await archive.read(BACKUP_FILE, DATA_MAX_BYTES);
  } catch {
    throw new BackupError("That zip file is damaged or too large.");
  }
  if (!json) throw new BackupError("That zip file is not a backup made by this app.");
  const names = new Set(archive.names);
  return {
    backup: parseBackup(json.toString("utf8")),
    receipts: {
      has: (id) => names.has(`receipts/${id}`),
      get: (id) =>
        archive.read(`receipts/${id}`, uploadRules.maxBytes).catch(() => {
          throw new BackupError("A receipt in that zip file is damaged. Nothing was changed.");
        }),
    },
  };
}

/** What a backup holds, to show before anything is changed. */
export function summarizeBackup(backup: Backup, receipts: Receipts) {
  const count = (group: "money" | "category") => backup.accounts.filter((a) => accountKinds[a.kind].group === group).length;
  return {
    exportedAt: backup.exportedAt,
    baseCurrency: backup.settings.baseCurrency,
    accounts: count("money"),
    categories: count("category"),
    transactions: backup.entries.filter((e) => e.kind !== "opening").length,
    payees: backup.payees.length,
    tags: backup.tags.length,
    rules: backup.rules.length,
    budgets: backup.budgets.length,
    recurring: backup.recurring.length,
    goals: backup.goals.length,
    receipts: backup.files.filter((f) => receipts.has(f.id)).length,
    missingReceipts: backup.files.filter((f) => !receipts.has(f.id)).length,
  };
}

async function insert<T extends PgTable>(tx: Tx, table: T, rows: T["$inferInsert"][]) {
  // In batches: one statement takes at most 65535 values.
  for (let i = 0; i < rows.length; i += 500) await tx.insert(table).values(rows.slice(i, i + 500));
}

const mapping = (rows: { id: string }[], own: Set<string>) => {
  const map = new Map(rows.map((row) => [row.id, own.has(row.id) ? row.id : crypto.randomUUID()]));
  return (old: string) => map.get(old)!;
};

/** Ids that are, or once were, of these books. */
async function ownIds(tx: Tx, workspaceId: string) {
  const tables = [financeAccount, financeTag, financeRecurring, financeDocument, financeEntry, financeGoal];
  const ids = new Set<string>();
  for (const table of tables) {
    for (const row of await tx.select({ id: table.id }).from(table).where(eq(table.workspaceId, workspaceId))) ids.add(row.id);
  }
  const logged = await tx
    .selectDistinct({ id: financeAuditChange.rowId })
    .from(financeAuditChange)
    .innerJoin(financeAuditEvent, eq(financeAuditEvent.id, financeAuditChange.eventId))
    .where(eq(financeAuditEvent.workspaceId, workspaceId));
  for (const row of logged) ids.add(row.id);
  return ids;
}

/**
 * Replaces everything in the books with the backup, in one transaction: all of it or nothing.
 * A record keeps its id when that is these books' own, so the audit log still finds it. Any other
 * gets a new one, so a file can't reach anyone else's rows.
 */
export async function restoreBackup(workspaceId: string, backup: Backup, receipts: Receipts) {
  const maybe = (map: (id: string) => string, id: string | null) => (id === null ? null : map(id));

  // Receipts go to storage first: the records point at objects that exist, or are not made.
  const fileIds = new Map<string, string>();
  const uploaded: (typeof financeFile.$inferInsert)[] = [];
  const undo = () => Promise.all(uploaded.map((file) => enqueue("delete-object", { bucket: file.bucket, key: file.key })));
  if (storageEnabled) {
    for (const file of backup.files) {
      let bytes: Uint8Array | undefined;
      try {
        bytes = await receipts.get(file.id);
      } catch (error) {
        await undo();
        throw error;
      }
      const accepted = (uploadRules.accept as readonly string[]).includes(file.contentType);
      if (!bytes || !accepted || bytes.length > uploadRules.maxBytes || !matchesType(bytes, file.contentType)) continue;
      const id = crypto.randomUUID();
      const key = `${filePrefix(workspaceId)}restored/${id}`;
      try {
        await putObject({ bucket, key, body: bytes, contentType: file.contentType });
      } catch (error) {
        await undo();
        throw error;
      }
      fileIds.set(file.id, id);
      uploaded.push({ id, workspaceId, bucket, key, name: file.name, contentType: file.contentType, size: bytes.length, createdAt: file.createdAt });
    }
  }

  let old: { bucket: string; key: string }[] = [];
  try {
    await change("backup.restore", async (tx) => {
      const own = await ownIds(tx, workspaceId);
      const account = mapping(backup.accounts, own);
      const tag = mapping(backup.tags, own);
      const recurring = mapping(backup.recurring, own);
      const document = mapping(backup.documents, own);
      const entry = mapping(backup.entries, own);
      const goal = mapping(backup.goals, own);

      // Lines first: accounts and bills can't be removed while anything points at them.
      for (const table of [financePosting, financeEntry, financeReconciliation, financeBudget, financeGoal, financeRule, financeRecurring, financeDocument, financePayee, financeTag, financeRate, financeWatchedCurrency, financeAccount]) {
        await tx.delete(table).where(eq(table.workspaceId, workspaceId));
      }
      // Files put away with something deleted earlier wait out their time.
      old = await tx.delete(financeFile).where(and(eq(financeFile.workspaceId, workspaceId), isNull(financeFile.deletedAt))).returning();

      const { baseCurrency, timeZone, noticeDays, noticeIncome, noticeOff, workspaceName, workspaceColor, workspacePicture } = backup.settings;
      const [{ ownerId }] = await tx
        .update(financeWorkspace)
        // Older backups may have no name in them, or no colour and picture.
        .set({ baseCurrency, timeZone, ...(workspaceName && { name: workspaceName }), ...(workspaceColor && { color: workspaceColor, picture: workspacePicture }) })
        .where(eq(financeWorkspace.id, workspaceId))
        .returning({ ownerId: financeWorkspace.ownerId });
      // What they chose already counts for their other workspaces too, so it stays.
      await tx.insert(financeNoticeSettings).values({ userId: ownerId, noticeDays, noticeIncome, noticeOff }).onConflictDoNothing();

      await insert(tx, financeAccount, backup.accounts.map((r) => ({ ...r, id: account(r.id), workspaceId, type: accountKinds[r.kind].type })));
      // Older backups may hold a payee twice, in other capitals; the first one stays.
      const payees = [...new Map(backup.payees.toReversed().map((r) => [r.name.trim().toLowerCase(), r])).values()];
      await insert(tx, financePayee, payees.map((r) => ({ ...r, workspaceId, categoryId: maybe(account, r.categoryId), accountId: maybe(account, r.accountId) })));
      await insert(tx, financeTag, backup.tags.map((r) => ({ ...r, id: tag(r.id), workspaceId })));
      await insert(tx, financeRecurring, backup.recurring.map((r) => ({ ...r, id: recurring(r.id), workspaceId, categoryId: account(r.categoryId), splits: r.splits?.map((line) => ({ ...line, categoryId: account(line.categoryId) })), accountId: maybe(account, r.accountId) })));
      await insert(tx, financeDocument, backup.documents.map((r) => ({ ...r, id: document(r.id), workspaceId })));
      await insert(tx, financeEntry, backup.entries.map((r) => ({ ...r, id: entry(r.id), workspaceId, recurringId: maybe(recurring, r.recurringId), refundOfId: null, feeOfId: null })));
      // Refunds and card fees are linked once every entry they can point at is there.
      for (const r of backup.entries) {
        if (!r.refundOfId && !r.feeOfId) continue;
        const links = { refundOfId: maybe(entry, r.refundOfId), feeOfId: maybe(entry, r.feeOfId) };
        await tx.update(financeEntry).set({ ...links, updatedAt: r.updatedAt }).where(eq(financeEntry.id, entry(r.id)));
      }
      await insert(tx, financePosting, backup.postings.map((r) => ({ ...r, workspaceId, entryId: entry(r.entryId), accountId: account(r.accountId), documentId: maybe(document, r.documentId) })));
      await insert(tx, financeReconciliation, backup.reconciliations.map((r) => ({ ...r, workspaceId, accountId: account(r.accountId), pendingEntryIds: r.pendingEntryIds.map(entry).filter(Boolean) })));
      await insert(tx, financeFile, uploaded);
      await insert(tx, financeAttachment, backup.attachments.filter((r) => fileIds.has(r.fileId)).map((r) => ({ entryId: entry(r.entryId), fileId: fileIds.get(r.fileId)! })));
      await insert(tx, financeEntryTag, backup.entryTags.map((r) => ({ entryId: entry(r.entryId), tagId: tag(r.tagId) })));
      await insert(tx, financeRate, backup.rates.map((r) => ({ ...r, workspaceId })));
      await insert(tx, financeWatchedCurrency, [...new Set(backup.watched)].map((currency) => ({ workspaceId, currency })));
      await insert(tx, financeBudget, backup.budgets.map((r) => ({ ...r, workspaceId, categoryId: account(r.categoryId) })));
      await insert(tx, financeGoal, backup.goals.map((r) => ({ ...r, id: goal(r.id), workspaceId, accountId: maybe(account, r.accountId) })));
      await insert(tx, financeRule, backup.rules.map((r) => ({ ...r, workspaceId, categoryId: maybe(account, r.categoryId), tagId: maybe(tag, r.tagId) })));
    });
  } catch (error) {
    await undo();
    throw error;
  }
  await Promise.all(old.map((file) => enqueue("delete-object", { bucket: file.bucket, key: file.key })));
}

/** Adds the chosen parts of a backup beside what is there. */
export async function mergeSetup(workspaceId: string, backup: Backup, parts: SetupPart[]) {
  const settings = await getSettings(workspaceId);
  return change("backup.merge", (tx) => mergeParts(tx, { id: workspaceId, baseCurrency: settings.baseCurrency }, backup, parts));
}
