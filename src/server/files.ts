import "server-only";

import { and, eq, inArray, isNull, lt, notExists, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { financeAttachment, financeFile, type FinanceFile } from "@/db/schema";
import { matchesType } from "@/lib/file-types";
import { DELETED_FILE_DAYS, uploadRules, type UploadedFile } from "@/lib/files";
import { logger } from "@/lib/logger";
import type { Tx } from "@/server/audit";
import { enqueue } from "@/server/jobs";
import { bucket, putObject } from "@/server/s3";

const DAY = 24 * 60 * 60 * 1000;

type Executor = Pick<typeof db, "select">;

export class UploadError extends Error {}

/** Where all files of one workspace are stored. */
export const filePrefix = (workspaceId: string) => `${workspaceId}/`;

/** Keeps keys readable and safe: letters, digits, dot, dash and underscore. */
function safeName(name: string) {
  const cleaned = name.normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-");
  return cleaned.slice(-100) || "file";
}

export function toUploadedFile(file: Pick<FinanceFile, "id" | "name" | "contentType" | "size">): UploadedFile {
  return { id: file.id, name: file.name, contentType: file.contentType, size: file.size };
}

/**
 * Removes uploads that never became part of a transaction, such as when the browser was closed
 * halfway through a form. Only those of a day ago: a newer one may still be in an open form.
 */
async function removeAbandoned(workspaceId: string) {
  const dayAgo = new Date(Date.now() - DAY);
  const rows = await db
    .select({ id: financeFile.id })
    .from(financeFile)
    .where(and(eq(financeFile.workspaceId, workspaceId), lt(financeFile.createdAt, dayAgo), isNull(financeFile.deletedAt), unattached()));
  await deleteFiles(workspaceId, rows.map((row) => row.id));
}

/** Validates and stores an upload, then records it. Throws `UploadError` for bad input. */
export async function saveUpload(workspaceId: string, file: File) {
  if (file.size === 0) throw new UploadError("The file is empty.");
  if (file.size > uploadRules.maxBytes) {
    throw new UploadError(`Files can be at most ${Math.round(uploadRules.maxBytes / 1024 / 1024)} MB.`);
  }
  const accepted: readonly string[] = uploadRules.accept;
  if (!accepted.includes(file.type)) throw new UploadError("This file type is not allowed.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  // The browser's type is only the file name's say-so.
  if (!matchesType(bytes, file.type)) throw new UploadError("That file is not what its name says it is.");

  const id = crypto.randomUUID();
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const key = `${filePrefix(workspaceId)}${now.getUTCFullYear()}/${month}/${id}-${safeName(file.name)}`;
  await putObject({ bucket, key, body: bytes, contentType: file.type });

  const [row] = await db
    .insert(financeFile)
    .values({ id, workspaceId, bucket, key, name: file.name.slice(0, 255), contentType: file.type, size: file.size })
    .returning();
  // The upload itself is done: tidying up can wait for the next one.
  await removeAbandoned(workspaceId).catch((error) => logger.warn({ err: error }, "could not remove abandoned uploads"));
  return row;
}

/** Files no transaction has any more. */
const unattached = (executor: Executor = db) =>
  notExists(executor.select().from(financeAttachment).where(eq(financeAttachment.fileId, financeFile.id)));

/** A file, only if it belongs to the workspace and wasn't deleted. */
export async function getUserFile(workspaceId: string, id: string) {
  const [row] = await db
    .select()
    .from(financeFile)
    .where(and(eq(financeFile.id, id), eq(financeFile.workspaceId, workspaceId), isNull(financeFile.deletedAt)));
  return row;
}

/** Ids from `ids` that exist and belong to the workspace. Pass a transaction as `executor` inside one. */
export async function ownedFileIds(workspaceId: string, ids: string[], executor: Executor = db) {
  if (ids.length === 0) return [];
  const rows = await executor
    .select({ id: financeFile.id })
    .from(financeFile)
    .where(and(eq(financeFile.workspaceId, workspaceId), inArray(financeFile.id, ids), isNull(financeFile.deletedAt)));
  return rows.map((row) => row.id);
}

/**
 * Puts away the files a transaction had, unless another one has them too. They can come back with
 * it for `DELETED_FILE_DAYS`; after that `purgeDeletedFiles` deletes them for good.
 */
export async function putAwayFiles(tx: Tx, workspaceId: string, ids: string[]) {
  if (ids.length === 0) return;
  await tx
    .update(financeFile)
    .set({ deletedAt: new Date() })
    .where(and(eq(financeFile.workspaceId, workspaceId), inArray(financeFile.id, ids), unattached(tx)));
}

/** Deletes everyone's files that were put away long enough ago. */
export async function purgeDeletedFiles(now = new Date()) {
  await deleteWhere(and(lt(financeFile.deletedAt, new Date(now.getTime() - DELETED_FILE_DAYS * DAY)), unattached()));
}

/** Deletes uploads that never became part of a transaction. */
export async function deleteFiles(workspaceId: string, ids: string[]) {
  if (ids.length === 0) return;
  await deleteWhere(and(eq(financeFile.workspaceId, workspaceId), inArray(financeFile.id, ids), isNull(financeFile.deletedAt), unattached()));
}

/** Records first, then the objects: a failed object delete only leaves an orphan. */
async function deleteWhere(which: SQL | undefined) {
  const rows = await db.delete(financeFile).where(which).returning();
  await Promise.all(rows.map((row) => enqueue("delete-object", { bucket: row.bucket, key: row.key })));
}

const globalForPurge = globalThis as unknown as { filePurge?: NodeJS.Timeout };

/** Purges when the server starts and every day after that. Called once. */
export function startFilePurge() {
  if (globalForPurge.filePurge) return;
  const purge = () => purgeDeletedFiles().catch((error) => logger.warn({ err: error }, "could not delete old files"));
  globalForPurge.filePurge = setInterval(purge, DAY);
  globalForPurge.filePurge.unref();
  void purge();
}
