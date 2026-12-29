/** What the search palette finds, and what it leaves out. */
import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));
vi.mock("@/server/s3", () => ({ bucket: "finance", storageEnabled: false, putObject: async () => {}, deleteObject: async () => {} }));

import { financeAccount } from "@/db/schema";
import { accountSchema, flowSchema, goalSchema, payeeDetailsSchema, tagSchema } from "@/lib/schemas";
import { noResults } from "@/lib/search";
import { search } from "@/server/search";
import * as service from "@/server/service";
import { db } from "@/test/db";
import { newWorkspace } from "@/test/people";

const DAY = "2025-06-20";
let me: string;

async function fill(workspaceId: string) {
  const [{ id: categoryId }] = (await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, workspaceId))).filter((a) => a.name === "Travel");
  await service.createAccount(workspaceId, accountSchema.parse({ name: "Travel card", kind: "prepaid", currency: "EUR" }));
  const accountId = await service.createAccount(workspaceId, accountSchema.parse({ name: "Bank", kind: "bank", currency: "EUR" }));
  await service.addPayee(workspaceId, payeeDetailsSchema.parse({ name: "World Tours", aliases: "WT TRAVEL BV" }));
  await service.saveTag(workspaceId, tagSchema.parse({ name: "Work travel", color: "blue" }));
  await service.saveTag(workspaceId, tagSchema.parse({ name: "Travel 2025", color: "red" }));
  await service.saveGoal(workspaceId, goalSchema.parse({ name: "Travel fund", targetAmount: "100", currency: "EUR", savedAmount: "" }));
  await service.recordFlow(
    workspaceId,
    flowSchema.parse({ type: "expense", amount: "10", currency: "EUR", date: DAY, description: "Travel guide", counterparty: "Bookshop", categoryId, settled: true, accountId }),
  );
}

beforeEach(async () => {
  me = await newWorkspace({ baseCurrency: "EUR" });
  await fill(me);
});

it("finds everything that has a page, whatever the capitals, best match first", async () => {
  const found = await search(me, " TRAVEL ", DAY);
  const names = (list: { name: string }[]) => list.map(({ name }) => name);
  expect({
    accounts: names(found.accounts),
    // By the name its bank uses.
    payees: names(found.payees),
    categories: names(found.categories),
    tags: names(found.tags),
    goals: names(found.goals),
    entries: found.entries.map(({ description }) => description),
    total: found.total,
  }).toEqual({
    accounts: ["Travel card"],
    payees: ["World Tours"],
    categories: ["Travel"],
    tags: ["Travel 2025", "Work travel"],
    goals: ["Travel fund"],
    entries: ["Travel guide"],
    total: 1,
  });
  // Someone only a transaction names is a payee too.
  expect((await search(me, "books", DAY)).payees).toEqual([{ name: "Bookshop" }]);
});

it("finds nothing of another workspace, and nothing for one letter", async () => {
  const other = await newWorkspace({ baseCurrency: "EUR" });
  expect(await search(other, "bookshop", DAY)).toEqual(noResults);
  expect(await search(other, "world", DAY)).toEqual(noResults);
  expect(await search(other, "fund", DAY)).toEqual(noResults);
  expect(await search(me, "t", DAY)).toEqual(noResults);
});
