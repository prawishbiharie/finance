/** Just enough ZIP for backups and .xlsx files. Server only (node:zlib). */
import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";

export type ZipFile = { name: string; data: Uint8Array };

/** One file as it sits in the archive at `offset`, with its line for the directory at the end. */
function pack({ name: fileName, data }: ZipFile, offset: number) {
  const name = Buffer.from(fileName, "utf8");
  const packed = deflateRawSync(data);
  // Already-compressed files (photos, PDFs) are stored as they are.
  const store = packed.length >= data.length;
  const body = store ? Buffer.from(data) : packed;
  // Shared by both headers: flags (UTF-8 names), method, 1980-01-01, checksum and sizes.
  const fields = Buffer.alloc(22);
  fields.writeUInt16LE(0x0800, 0);
  fields.writeUInt16LE(store ? 0 : 8, 2);
  fields.writeUInt16LE(0x21, 6);
  fields.writeUInt32LE(crc32(data), 8);
  fields.writeUInt32LE(body.length, 12);
  fields.writeUInt32LE(data.length, 16);
  fields.writeUInt16LE(name.length, 20);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  fields.copy(local, 6);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  fields.copy(central, 8);
  central.writeUInt32LE(offset, 42);
  return { bytes: Buffer.concat([local, name, body]), entry: Buffer.concat([central, name]) };
}

function directory(entries: Buffer[], offset: number) {
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(entries.reduce((sum, entry) => sum + entry.length, 0), 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...entries, end]);
}

/** A ZIP piece by piece, one file in memory at a time, for one that may be large. */
export async function* zipStream(files: Iterable<ZipFile> | AsyncIterable<ZipFile>) {
  const entries: Buffer[] = [];
  let offset = 0;
  for await (const file of files) {
    const { bytes, entry } = pack(file, offset);
    entries.push(entry);
    offset += bytes.length;
    yield bytes;
  }
  yield directory(entries, offset);
}

/** A ZIP in one piece. */
export function zip(files: ZipFile[]) {
  const parts: Buffer[] = [];
  const entries: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const { bytes, entry } = pack(file, offset);
    parts.push(bytes);
    entries.push(entry);
    offset += bytes.length;
  }
  return Buffer.concat([...parts, directory(entries, offset)]);
}

/** Bytes that can be read in parts, so a large file can stay on disk. */
export type Source = { size: number; read: (from: number, length: number) => Promise<Buffer> };

export function memorySource(bytes: Uint8Array): Source {
  const buffer = Buffer.from(bytes);
  return { size: buffer.length, read: async (from, length) => buffer.subarray(from, from + length) };
}

/** The end record is 22 bytes, plus a comment of at most 65535. */
const END_AT_MOST = 22 + 65_535;

/** Opens a ZIP. Its files are read one by one, each up to a limit, so a small ZIP can't fill memory. */
export async function openZip(source: Source) {
  const tail = await source.read(Math.max(0, source.size - END_AT_MOST), END_AT_MOST);
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw new Error("not a zip file");
  const list = await source.read(tail.readUInt32LE(end + 16), tail.readUInt32LE(end + 12));
  const files = new Map<string, { method: number; packed: number; local: number }>();
  let at = 0;
  for (let i = tail.readUInt16LE(end + 10); i > 0; i--) {
    if (list.readUInt32LE(at) !== 0x02014b50) throw new Error("damaged zip file");
    const nameLength = list.readUInt16LE(at + 28);
    files.set(list.toString("utf8", at + 46, at + 46 + nameLength), {
      method: list.readUInt16LE(at + 10),
      packed: list.readUInt32LE(at + 20),
      local: list.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + list.readUInt16LE(at + 30) + list.readUInt16LE(at + 32);
  }
  return {
    names: [...files.keys()],
    /** One file's contents; undefined when it isn't there. Throws when it unpacks to over `limit`. */
    async read(name: string, limit: number) {
      const file = files.get(name);
      if (!file) return undefined;
      if (file.method !== 0 && file.method !== 8) throw new Error("unsupported zip compression");
      if (file.packed > limit) throw new Error("zip file is too large");
      const header = await source.read(file.local, 30);
      const start = file.local + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
      const body = await source.read(start, file.packed);
      return file.method === 0 ? body : inflateRawSync(body, { maxOutputLength: Math.max(1, limit) });
    },
  };
}
