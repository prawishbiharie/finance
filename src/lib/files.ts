/**
 * Receipts and documents: what may be uploaded, and the browser helpers for the file API.
 * Safe to import in client code (no secrets). Storage itself is in `server/s3.ts`.
 */
import type { Format } from "@/lib/format";

export const uploadRules = {
  /** Scanned receipts, photos, invoices and statements: images and PDFs. */
  accept: ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"],
  maxBytes: 20 * 1024 * 1024,
} as const;

/** How long the files of something deleted are kept, so they can come back with it. */
export const DELETED_FILE_DAYS = 30;

/** What the upload endpoint returns and attachment lists render. */
export type UploadedFile = {
  id: string;
  name: string;
  contentType: string;
  size: number;
};

/** URL that streams a stored file (auth-checked). Add `?download=1` to force a download. */
export function fileUrl(id: string) {
  return `/api/files/${id}`;
}

/** "1.5 MB", "20 MB". */
export function formatBytes(bytes: number, format: Format) {
  const short = (n: number) => format.decimal(n.toFixed(1).replace(/\.0$/, ""));
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${short(bytes / 1024 / 1024)} MB`;
  return `${short(bytes / 1024 ** 3)} GB`;
}

/** Uploads one file from the browser. Throws with a readable message. */
export async function uploadFile(file: File): Promise<UploadedFile> {
  const body = new FormData();
  body.append("file", file);
  const response = await fetch("/api/files", { method: "POST", body });
  const result = (await response.json().catch(() => null)) as { file?: UploadedFile; error?: string } | null;
  if (!response.ok || !result?.file) throw new Error(result?.error ?? `Upload failed (${response.status})`);
  return result.file;
}

/** Deletes a file the user uploaded (e.g. removed from a form before saving). */
export async function deleteUploadedFile(id: string) {
  const response = await fetch(fileUrl(id), { method: "DELETE" });
  if (!response.ok && response.status !== 404) throw new Error(`Delete failed (${response.status})`);
}
