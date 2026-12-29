import "server-only";

import { createWriteStream } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";

import type { Source } from "@/lib/zip";

export class TooLargeError extends Error {}

/**
 * Puts a request's body in a temporary file and hands it over to be read in parts, so a large
 * upload never has to fit in memory. The file is gone again when `handle` is done.
 */
export async function withUpload<T>(request: Request, maxBytes: number, handle: (source: Source) => Promise<T>) {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new TooLargeError();
  const folder = await mkdtemp(join(tmpdir(), "finance-upload-"));
  try {
    const path = join(folder, "file");
    let size = 0;
    const count = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        done(size > maxBytes ? new TooLargeError() : null, chunk);
      },
    });
    if (request.body) await pipeline(Readable.fromWeb(request.body as ReadableStream), count, createWriteStream(path));
    if (size === 0) return await handle({ size: 0, read: async () => Buffer.alloc(0) });
    const file = await open(path);
    try {
      return await handle({
        size,
        read: async (from, length) => {
          const buffer = Buffer.alloc(Math.max(0, Math.min(length, size - from)));
          await file.read(buffer, 0, buffer.length, from);
          return buffer;
        },
      });
    } finally {
      await file.close();
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
