/** Backup and restore against a real Postgres (PGlite), and the file formats around them. */
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));
const objects = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock("@/server/s3", () => ({
  bucket: "finance",
  storageEnabled: true,
  putObject: async ({ key, body }: { key: string; body: Uint8Array }) => void objects.set(key, body),
  getObject: async (_bucket: string, key: string) => ({ body: new Response(new Uint8Array(objects.get(key)!)).body }),
  deleteObject: async (_bucket: string, key: string) => void objects.delete(key),
}));

import { financeAccount, financeBudget, financeFile, financeGoal, financeRule, financeTag } from "@/db/schema";
import { BACKUP_FILE } from "@/lib/backup";
import { parseBackup } from "@/lib/backup";
import { accountSchema, budgetSchema, flowSchema, goalSchema, payeeDetailsSchema, recurringSchema, ruleSchema, settleSchema, tagSchema, transferSchema } from "@/lib/schemas";
import { parseOfx, parseQif, statementTable } from "@/lib/statement";
import { memorySource, openZip, zip, zipStream } from "@/lib/zip";
import { backupFiles, collectBackup, mergeSetup, readBackup, restoreBackup, summarizeBackup } from "@/server/backup";
import * as queries from "@/server/queries";
import * as service from "@/server/service";
import { TooLargeError, withUpload } from "@/server/upload-source";
import { workspacePicture } from "@/server/workspaces";
import { db } from "@/test/db";
import { newPerson, newWorkspace } from "@/test/people";

const ids = async (workspaceId: string) =>
  Object.fromEntries((await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, workspaceId))).map((a) => [a.name, a.id]));

/** Books with a bit of everything that points at something else. */
async function books() {
  const me = await newWorkspace();
  const account = await ids(me);
  await service.saveTag(me, tagSchema.parse({ name: "Trip", color: "blue" }));
  await service.savePayee(me, payeeDetailsSchema.parse({ name: "Power", categoryId: account.Groceries, accountId: account.Cash, notes: "Meter 7", contact: "555 0100", bank: "Bank A", aliases: "PWR 12\nPower Ltd" }));
  const [tag] = await db.select().from(financeTag).where(eq(financeTag.workspaceId, me));
  const [file] = await db
    .insert(financeFile)
    .values({ workspaceId: me, bucket: "finance", key: `${me}/receipt`, name: "receipt.pdf", contentType: "application/pdf", size: 9 })
    .returning();
  objects.set(file.key, Buffer.from("%PDF-test"));
  const spend = { type: "expense", currency: "EUR", categoryId: account.Groceries, accountId: account.Cash, date: "2026-03-02" } as const;
  await service.recordFlow(me, flowSchema.parse({ ...spend, description: "Shop", amount: "20", settled: true, tagIds: [tag.id], fileIds: [file.id] }));
  await service.recordFlow(me, flowSchema.parse({ ...spend, description: "Bill", amount: "50", settled: false, counterparty: "Power", dueDate: "2026-04-01" }));
  const bill = (await queries.listDocuments(me, "payable", "2026-03-10"))[0];
  await service.settleDocument(me, settleSchema.parse({ documentId: bill.id, accountId: account.Cash, amount: "30", date: "2026-03-05" }));
  await service.createAccount(me, accountSchema.parse({ name: "Bank", kind: "bank", currency: "USD" }));
  const bank = (await ids(me)).Bank;
  const card = await service.createAccount(me, accountSchema.parse({ name: "Card", kind: "prepaid", currency: "EUR", details: { cardFee: "0.9" } }));
  await service.settleDocument(me, settleSchema.parse({ documentId: bill.id, accountId: card, amount: "20", date: "2026-03-06", cardFee: true }));
  await service.recordTransfer(me, transferSchema.parse({ fromAccountId: account.Cash, toAccountId: bank, amount: "10", toAmount: "11", date: "2026-03-02", description: "Exchange" }));
  await service.saveRecurring(me, recurringSchema.parse({ type: "expense", name: "Netflix", splits: [{ categoryId: account.Subscriptions, amount: "11.90" }, { categoryId: account["Fees & charges"], amount: "0.10" }], accountId: account.Cash, amount: "12", currency: "EUR", frequency: "monthly", nextDate: "2026-04-01" }));
  await service.saveRule(me, ruleSchema.parse({ match: "netflix", type: "expense", categoryId: account.Subscriptions, tagId: tag.id }));
  return me;
}

/** The backup as it is downloaded. */
async function archive(workspaceId: string, options?: { receipts: boolean }) {
  const { files } = await backupFiles(workspaceId, options);
  const parts: Uint8Array[] = [];
  for await (const part of zipStream(files())) parts.push(part);
  return Buffer.concat(parts);
}
const read = (bytes: Uint8Array) => readBackup(memorySource(bytes));

/** The backup with ids taken out, to compare two sets of books. */
async function shape(workspaceId: string) {
  const { data } = await collectBackup(workspaceId);
  const names = new Map(data.accounts.map((a) => [a.id, a.name]));
  return {
    accounts: data.accounts.map((a) => `${a.name}:${a.type}`).sort(),
    postings: data.postings.map((p) => `${names.get(p.accountId)} ${p.amount} ${p.currency} ${Boolean(p.documentId)}`).sort(),
    entries: data.entries.map((e) => `${e.date} ${e.description} ${e.kind}`).sort(),
    counts: [data.documents.length, data.tags.length, data.entryTags.length, data.attachments.length, data.recurring.length, data.rules.length],
  };
}

describe("backup and restore", () => {
  it("keeps payee details, pointing at the new accounts", async () => {
    const from = await books();
    const { backup } = await read(await archive(from));
    const to = await newWorkspace();
    await restoreBackup(to, backup, new Map());
    const account = await ids(to);
    expect(await queries.payeeDefaults(to)).toEqual([{ name: "Power", categoryId: account.Groceries, accountId: account.Cash }]);
    expect(await queries.getPayee(to, "Power")).toMatchObject({ notes: "Meter 7", contact: "555 0100", bank: "Bank A", aliases: ["PWR 12", "Power Ltd"] });

    // Backups from before a website had a field of its own.
    const older = JSON.parse(JSON.stringify(backup));
    const [{ aliases, contact, website, bank, ...power }] = older.payees;
    expect([aliases, contact, website, bank]).toEqual([["PWR 12", "Power Ltd"], "555 0100", null, "Bank A"]);
    older.payees = [{ ...power, contact: "power.example" }, { ...power, name: "Water", contact: "555 0199" }, { ...power, name: "Gas", contact: null }];
    expect(parseBackup(JSON.stringify(older)).payees.map((payee) => [payee.name, payee.contact, payee.website, payee.aliases])).toEqual([
      ["Power", null, "power.example", []],
      ["Water", "555 0199", null, []],
      ["Gas", null, null, []],
    ]);
  });

  it("adds payees to a workspace that has some, without two sharing a name", async () => {
    const { backup } = await read(await archive(await books()));
    const names = async (id: string) => Object.fromEntries((await queries.recentCounterparties(id)).map((payee) => [payee.name, payee.aliases]));
    const payee = (name: string, aliases = "") => payeeDetailsSchema.parse({ name, aliases });

    const one = await newWorkspace();
    await service.addPayee(one, payee("Electric", "pwr 12"));
    expect(await mergeSetup(one, backup, ["payees"])).toEqual({ added: { payees: 1 }, skipped: 0 });
    expect(await names(one)).toEqual({ Electric: ["pwr 12"], Power: ["Power Ltd"] });
    expect(await mergeSetup(one, backup, ["payees"])).toEqual({ added: {}, skipped: 1 });

    const two = await newWorkspace();
    await service.addPayee(two, payee("Electric", "Power"));
    expect(await mergeSetup(two, backup, ["payees"])).toEqual({ added: {}, skipped: 1 });
    expect(await names(two)).toEqual({ Electric: ["Power"] });
  });

  it("keeps a card's fee with the payment it came on top of", async () => {
    const { backup } = await read(await archive(await books()));
    const to = await newWorkspace();
    await restoreBackup(to, backup, new Map());
    const { data } = await collectBackup(to);
    const fee = data.entries.find((e) => e.feeOfId)!;
    expect([fee.description, data.entries.find((e) => e.id === fee.feeOfId)!.description]).toEqual(["Card fee: Bill", "Paid: Bill"]);
    // A backup from before there were any still reads.
    const older = { ...backup, entries: backup.entries.map((entry) => ({ ...entry, feeOfId: undefined })) };
    expect(parseBackup(JSON.stringify(older)).entries.every((e) => e.feeOfId === null)).toBe(true);
  });

  it("keeps the split of a recurring item, pointing at the new categories", async () => {
    const { backup } = await read(await archive(await books()));
    const to = await newWorkspace();
    await restoreBackup(to, backup, new Map());
    const merged = await newWorkspace();
    await mergeSetup(merged, backup, ["recurring"]);
    for (const workspaceId of [to, merged]) {
      const account = await ids(workspaceId);
      const [item] = await queries.listRecurring(workspaceId);
      expect(item).toMatchObject({
        categoryId: account.Subscriptions,
        splits: [{ categoryId: account.Subscriptions, amount: "11.9000" }, { categoryId: account["Fees & charges"], amount: "0.1000" }],
      });
    }

    // A split that lost a category here isn't added in part.
    const less = await newWorkspace();
    await service.deleteAccount(less, (await ids(less))["Fees & charges"]);
    expect((await mergeSetup(less, backup, ["recurring"])).added).toEqual({});
  });

  it("reads a backup from before recurring items could be split, and refuses a split that is off", async () => {
    const { data } = await collectBackup(await books());
    const withSplits = (splits: unknown) => JSON.stringify({ ...data, recurring: data.recurring.map((row) => ({ ...row, splits })) });
    expect(parseBackup(withSplits(undefined)).recurring[0].splits).toBeNull();
    const [first, second] = data.recurring[0].splits!;
    expect(() => parseBackup(withSplits([first, { ...second, amount: "0.2000" }]))).toThrow(/does not add up/);
    expect(() => parseBackup(withSplits([first, { ...second, categoryId: crypto.randomUUID() }]))).toThrow(/a category is missing/);
  });

  it("restores the same books into another account, under new ids", async () => {
    const from = await books();
    const { backup, receipts } = await read(await archive(from));
    const into = await newWorkspace();
    await restoreBackup(into, backup, receipts);

    expect(await shape(into)).toEqual(await shape(from));
    const restored = (await collectBackup(into)).data;
    expect(restored.accounts.some((a) => backup.accounts.some((b) => a.id === b.id))).toBe(false);
    const [file] = await db.select().from(financeFile).where(eq(financeFile.workspaceId, into));
    expect(Buffer.from(objects.get(file.key)!).toString()).toBe("%PDF-test");
    // Restoring over books that already hold data works too, and the source is untouched.
    await restoreBackup(into, backup, receipts);
    expect(await shape(into)).toEqual(await shape(from));
  });

  it("brings back the workspace's settings and the owner's own notification choices", async () => {
    const [ann, ben] = [await newPerson("Ann"), await newPerson("Ben")];
    const from = await newWorkspace({ baseCurrency: "USD" }, ann.id);
    const choices = { noticeDays: 14, noticeIncome: false, noticeOff: ["rate" as const] };
    const look = { color: "teal" as const, picture: "data:image/jpeg;base64,/9j/AAAA" };
    await service.updateWorkspace(from, { name: "Home", timeZone: "America/Paramaribo", ...look });
    await service.updateNoticeSettings(ann.id, choices);
    const { backup, receipts } = await read(await archive(from));
    expect(backup.settings).toEqual({ baseCurrency: "USD", timeZone: "America/Paramaribo", workspaceName: "Home", workspaceColor: look.color, workspacePicture: look.picture, ...choices });

    const into = await newWorkspace({}, ben.id);
    await restoreBackup(into, backup, receipts);
    expect(await service.getSettings(into)).toMatchObject({ id: into, ownerId: ben.id, baseCurrency: "USD", timeZone: "America/Paramaribo", name: "Home", color: "teal" });
    expect(await workspacePicture(into)).toBe(look.picture);
    expect(await service.getNoticeSettings(ben.id)).toMatchObject(choices);

    // Choices someone has made already stay: they count for their other workspaces too. And a
    // backup from before every workspace had a name, colour and picture leaves this one's as they are.
    const own = { noticeDays: 3, noticeIncome: true, noticeOff: [] };
    await service.updateNoticeSettings(ben.id, own);
    await restoreBackup(into, { ...backup, settings: { ...backup.settings, workspaceName: null, workspaceColor: null, workspacePicture: null } }, receipts);
    expect([await service.getNoticeSettings(ben.id), (await service.getSettings(into))!, await workspacePicture(into)]).toMatchObject([own, { name: "Home", color: "teal" }, look.picture]);
  });

  it("refuses books that don't balance or point outside the file", async () => {
    const original = JSON.stringify((await collectBackup(await books())).data);
    const edit = (change: (data: ReturnType<typeof JSON.parse>) => void) => {
      const data = JSON.parse(original);
      change(data);
      return Buffer.from(JSON.stringify(data));
    };
    await expect(read(edit((d) => (d.postings[0].weight = "999")))).rejects.toThrow(/does not balance/);
    await expect(read(edit((d) => (d.postings[0].accountId = "someone-elses")))).rejects.toThrow(/missing/);
    await expect(read(edit((d) => (d.accounts[1].name = d.accounts[0].name.toUpperCase())))).rejects.toThrow(/same name/);
    await expect(read(edit((d) => (d.app = "other")))).rejects.toThrow(/not a backup/);
    await expect(read(Buffer.from("nonsense"))).rejects.toThrow(/not a backup/);
    await expect(read(zip([{ name: "other.txt", data: Buffer.from("x") }]))).rejects.toThrow(/not a backup/);
  });

  it("leaves receipts out when asked, and says which are missing", async () => {
    const { backup, receipts } = await read(await archive(await books(), { receipts: false }));
    expect(summarizeBackup(backup, receipts)).toMatchObject({ receipts: 0, missingReceipts: 1 });
  });

  it("adds only what is missing when merging", async () => {
    const { backup } = await read(await archive(await books()));
    const into = await newWorkspace();
    const first = await mergeSetup(into, backup, ["categories", "tags", "rules", "recurring"]);
    expect(first.added).toMatchObject({ tags: 1, rules: 1, recurring: 1 });
    const again = await mergeSetup(into, backup, ["categories", "tags", "rules", "recurring"]);
    expect(again.added).toEqual({});
    expect((await collectBackup(into)).data.entries).toHaveLength(0);
  });

  it("never turns an amount in one base currency into the same number of another", async () => {
    const from = await newWorkspace({ baseCurrency: "EUR" });
    const { Groceries } = await ids(from);
    await service.setBudget(from, budgetSchema.parse({ categoryId: Groceries, month: "2026-03-01", amount: "500" }));
    await service.saveRule(from, ruleSchema.parse({ match: "big shop", type: "expense", amountOver: "100", categoryId: Groceries }));
    await service.saveRule(from, ruleSchema.parse({ match: "shop", type: "expense", categoryId: Groceries }));
    const { backup } = await read(await archive(from));

    const other = await newWorkspace({ baseCurrency: "USD" });
    expect(await mergeSetup(other, backup, ["budgets", "rules"])).toEqual({ added: { rules: 1 }, skipped: 2 });
    expect(await db.select().from(financeBudget).where(eq(financeBudget.workspaceId, other))).toEqual([]);
    expect((await db.select().from(financeRule).where(eq(financeRule.workspaceId, other))).map((r) => r.match)).toEqual(["shop"]);

    expect(await mergeSetup(await newWorkspace({ baseCurrency: "EUR" }), backup, ["budgets", "rules"])).toEqual({ added: { budgets: 1, rules: 2 }, skipped: 0 });
  });

  it("links a goal only to an account in its currency that no goal follows yet", async () => {
    const savings = async (workspaceId: string, currency: string) => {
      await service.createAccount(workspaceId, accountSchema.parse({ name: "Savings", kind: "savings", currency }));
      return (await ids(workspaceId)).Savings;
    };
    const goal = (name: string, currency: string, accountId: string) => goalSchema.parse({ name, targetAmount: "1000", currency, accountId });
    const from = await newWorkspace();
    await service.saveGoal(from, goal("House", "EUR", await savings(from, "EUR")));
    const { backup } = await read(await archive(from));
    const linked = async (workspaceId: string) =>
      (await db.select().from(financeGoal).where(eq(financeGoal.workspaceId, workspaceId))).find((g) => g.name === "House")!.accountId;

    const same = await newWorkspace();
    const account = await savings(same, "EUR");
    await mergeSetup(same, backup, ["goals"]);
    expect(await linked(same)).toBe(account);

    const otherCurrency = await newWorkspace();
    await savings(otherCurrency, "USD");
    await mergeSetup(otherCurrency, backup, ["goals"]);
    expect(await linked(otherCurrency)).toBeNull();

    const taken = await newWorkspace();
    await service.saveGoal(taken, goal("Car", "EUR", await savings(taken, "EUR")));
    await mergeSetup(taken, backup, ["goals"]);
    expect(await linked(taken)).toBeNull();
  });
});

describe("file formats", () => {
  it("zips and unzips, within a limit", async () => {
    const files = [{ name: BACKUP_FILE, data: Buffer.from("a".repeat(1000)) }, { name: "b", data: Buffer.from([1, 2, 3]) }];
    const opened = await openZip(memorySource(zip(files)));
    expect(opened.names).toEqual([BACKUP_FILE, "b"]);
    expect(await opened.read("b", 10)).toEqual(Buffer.from([1, 2, 3]));
    expect(await opened.read("c", 10)).toBeUndefined();
    expect((await opened.read(BACKUP_FILE, 1000))?.toString()).toBe("a".repeat(1000));
    await expect(opened.read(BACKUP_FILE, 500)).rejects.toThrow();
  });

  it("writes the same archive piece by piece", async () => {
    const files = [{ name: "a.txt", data: Buffer.from("hello") }, { name: "b", data: Buffer.from([1, 2, 3]) }];
    const parts: Uint8Array[] = [];
    for await (const part of zipStream(files)) parts.push(part);
    expect(Buffer.concat(parts)).toEqual(zip(files));
  });

  it("keeps an upload on disk only while it is read, and refuses one over the limit", async () => {
    const send = () => new Request("http://localhost/", { method: "POST", body: Buffer.from("0123456789") });
    const seen = await withUpload(send(), 10, async (source) => [source.size, (await source.read(8, 50)).toString()]);
    expect(seen).toEqual([10, "89"]);
    await expect(withUpload(send(), 9, async () => "read")).rejects.toThrow(TooLargeError);
  });

  it("reads OFX with open tags", () => {
    const [statement] = parseOfx("<OFX><STMTRS><ACCTID>123456789<BANKTRANLIST><STMTTRN><DTPOSTED>20260302120000\n<TRNAMT>-12.5000\n<NAME>Caf&amp; One\n<MEMO>Coffee\n</STMTTRN></BANKTRANLIST></STMTRS></OFX>");
    expect(statement.name).toBe("Account 6789");
    expect(statementTable(statement).rows).toEqual([["20260302", "Coffee", "Caf& One", "-12.50"]]);
  });

  it("never takes thousands for padding", () => {
    const amounts = ["1,000", "2,500", "1.234.000", "12.5000", "12.50010", "-7.00000", "1000"];
    const rows = amounts.map((amount) => ({ date: "", amount, payee: "", description: "" }));
    expect(statementTable({ name: "", rows }).rows.map((row) => row[3])).toEqual(["1,000", "2,500", "1.234.000", "12.50", "12.5001", "-7.00", "1000"]);
  });

  it("reads QIF with several accounts", () => {
    const found = parseQif("!Account\nNCash\nTCash\n^\n!Type:Cash\nD3/ 2'26\nT-1,234.00\nPShop\n^\n!Account\nNBank\nTBank\n^\n!Type:Bank\nD03/03/2026\nT5\nMPay\n^\n");
    expect(found.map((s) => [s.name, s.rows.length])).toEqual([["Cash", 1], ["Bank", 1]]);
    expect(found[0].rows[0]).toEqual({ date: "3/2/26", amount: "-1,234.00", payee: "Shop", description: "Shop" });
  });
});
