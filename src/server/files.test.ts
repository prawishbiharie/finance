import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));
const deleted = vi.hoisted(() => [] as string[]);
vi.mock("@/server/s3", () => ({
  bucket: "finance",
  storageEnabled: true,
  putObject: async () => {},
  deleteObject: async (_bucket: string, key: string) => void deleted.push(key),
}));

import { financeAccount, financeAttachment, financeFile } from "@/db/schema";
import { flowSchema } from "@/lib/schemas";
import { deleteFiles, getUserFile, ownedFileIds, purgeDeletedFiles, saveUpload } from "@/server/files";
import * as service from "@/server/service";
import { db } from "@/test/db";
import { newWorkspace } from "@/test/people";

let me: string;
let entryId: string;
const files = async () => (await db.select().from(financeFile).where(eq(financeFile.workspaceId, me))).map((file) => file.name).sort();
const add = async (name: string, hoursAgo: number) => {
  const createdAt = new Date(Date.now() - hoursAgo * 3_600_000);
  const [file] = await db
    .insert(financeFile)
    .values({ workspaceId: me, bucket: "finance", key: `${me}/${name}`, name, contentType: "application/pdf", size: 1, createdAt })
    .returning();
  return file.id;
};

beforeEach(async () => {
  deleted.length = 0;
  me = await newWorkspace();
  const accounts = await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, me));
  const id = (name: string) => accounts.find((account) => account.name === name)!.id;
  entryId = await service.recordFlow(
    me,
    flowSchema.parse({ type: "expense", amount: "10", currency: "EUR", date: "2025-03-10", description: "Test", categoryId: id("Groceries"), settled: true, accountId: id("Cash") }),
  );
});

describe("uploads", () => {
  it("clears what was left behind a day ago when something new arrives", async () => {
    const kept = await add("attached.pdf", 48);
    await db.insert(financeAttachment).values({ entryId, fileId: kept });
    await add("abandoned.pdf", 25);
    await add("in an open form.pdf", 1);
    await saveUpload(me, new File(["%PDF-1.7 test"], "new.pdf", { type: "application/pdf" }));
    expect(await files()).toEqual(["attached.pdf", "in an open form.pdf", "new.pdf"]);
    expect(deleted).toEqual([`${me}/abandoned.pdf`]);
  });

  it("doesn't delete a file a transaction still has", async () => {
    const attached = await add("attached.pdf", 1);
    await db.insert(financeAttachment).values({ entryId, fileId: attached });
    await deleteFiles(me, [attached]);
    expect(await files()).toEqual(["attached.pdf"]);
  });

  it("keeps what was taken off or deleted for 30 days, out of reach", async () => {
    const attached = await add("attached.pdf", 1);
    await db.insert(financeAttachment).values({ entryId, fileId: attached });
    await service.removeAttachment(me, entryId, attached);
    expect([await files(), deleted]).toEqual([["attached.pdf"], []]);
    expect([await getUserFile(me, attached), await ownedFileIds(me, [attached])]).toEqual([undefined, []]);
    // Not by clearing out an unused upload either.
    await deleteFiles(me, [attached]);
    await saveUpload(me, new File(["%PDF-1.7 test"], "new.pdf", { type: "application/pdf" }));
    const day = 24 * 3_600_000;
    await purgeDeletedFiles(new Date(Date.now() + 29 * day));
    expect(await files()).toEqual(["attached.pdf", "new.pdf"]);
    await purgeDeletedFiles(new Date(Date.now() + 31 * day));
    expect([await files(), deleted]).toEqual([["new.pdf"], [`${me}/attached.pdf`]]);
  });
});
