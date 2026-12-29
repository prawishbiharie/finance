/** Reading the audit log: what each line says, the filters, one item's history and the download. */
import { desc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));
vi.mock("@/lib/auth", () => ({ auth: {} }));
vi.mock("@/lib/rate-limit", () => ({ rateLimitResponse: async () => undefined }));
vi.mock("@/server/s3", () => ({ bucket: "finance", storageEnabled: true, putObject: async () => {}, deleteObject: async () => {} }));

import { financeAccount, financeAuditChange, financeAuditEvent, financeRule } from "@/db/schema";
import { eventSummary, eventTitle, itemSummary } from "@/lib/audit-describe";
import { parseAuditFilters } from "@/lib/audit-filters";
import { standardFormat } from "@/lib/format";
import {
  accountSchema,
  budgetSchema,
  bulkCategorySchema,
  bulkDeleteSchema,
  bulkTagSchema,
  flowSchema,
  goalSchema,
  importSchema,
  payeeDetailsSchema,
  rateSchema,
  reconcileSchema,
  recurringSchema,
  renamePayeeSchema,
  ruleSchema,
  settleSchema,
  tagSchema,
  transferSchema,
  type FlowInput,
} from "@/lib/schemas";
import { asActor, logEvent } from "@/server/audit";
import { backupFiles, readBackup, restoreBackup } from "@/server/backup";
import { updateBaseCurrency } from "@/server/base-currency";
import { auditTable, transactionsTable } from "@/server/exports";
import * as queries from "@/server/queries";
import * as service from "@/server/service";
import { memorySource, zipStream } from "@/lib/zip";
import { db } from "@/test/db";
import { newWorkspace } from "@/test/people";

const TZ = "America/Paramaribo";
let me: string;
let id: Record<string, string>;

const flow = (input: Partial<FlowInput>, entryId?: string) =>
  service.recordFlow(me, flowSchema.parse({ type: "expense", amount: "10", currency: "EUR", date: "2025-03-10", description: "Shop", categoryId: id.Groceries, accountId: id.Bank, settled: true, ...input }), entryId);
const list = async (filters = {}) => (await queries.listAudit(me, filters, TZ, standardFormat)).events;
/** The newest lines as the page shows them. */
const lines = async (count: number, filters = {}) =>
  (await list(filters)).slice(0, count).map((event) => {
    const { name, text } = eventSummary(event, standardFormat);
    return [eventTitle(event), name, text].filter((part) => part !== undefined && part !== "");
  });
const last = async () => (await db.select().from(financeAuditEvent).where(eq(financeAuditEvent.workspaceId, me)).orderBy(desc(financeAuditEvent.id)).limit(1))[0];

beforeEach(async () => {
  vi.setSystemTime("2025-06-20T15:00:00Z");
  me = await newWorkspace({ timeZone: TZ });
  await service.createAccount(me, accountSchema.parse({ name: "Bank", kind: "bank", currency: "EUR" }));
  await service.createAccount(me, accountSchema.parse({ name: "Wallet", kind: "cash", currency: "EUR" }));
  id = Object.fromEntries((await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, me))).map((a) => [a.name, a.id]));
});

describe("what a line says", () => {
  it("tells the old and the new value of an edit, whichever part of a transaction it is", async () => {
    const entry = await flow({ amount: "100" });
    await flow({ amount: "120" }, entry);
    await flow({ amount: "120", categoryId: id["Eating out"] }, entry);
    await flow({ amount: "120", categoryId: id["Eating out"], accountId: id.Wallet }, entry);
    await flow({ amount: "120", categoryId: id["Eating out"], accountId: id.Wallet, date: "2025-03-11", notes: "Late", description: "Restaurant" }, entry);
    await flow({ amount: "120", categoryId: "", splits: [{ categoryId: id.Groceries, amount: "20" }, { categoryId: id["Eating out"], amount: "100" }], accountId: id.Wallet, date: "2025-03-11", notes: "Late", description: "Restaurant" }, entry);
    await flow({ type: "income", amount: "120", categoryId: id.Salary, accountId: id.Wallet, date: "2025-03-11", notes: "Late", description: "Restaurant" }, entry);
    expect(await lines(7)).toEqual([
      ["Edited a transaction", "Restaurant", "Type Expense → Income · Category Eating out €100.00, Groceries €20.00 → Salary · 2 more"],
      ["Edited a transaction", "Restaurant", "Category Eating out → Eating out €100.00, Groceries €20.00"],
      ["Edited a transaction", "Restaurant", "Date Mar 10, 2025 → Mar 11, 2025 · Description Shop → Restaurant · 1 more"],
      // Only its lines changed here, so it goes by the name it has now.
      ["Edited a transaction", "Restaurant", "Paid from Bank → Wallet"],
      ["Edited a transaction", "Restaurant", "Category Groceries → Eating out"],
      ["Edited a transaction", "Restaurant", "Amount €100.00 → €120.00"],
      ["Added a transaction", "Shop", "€100.00 · Groceries"],
    ]);
  });

  it("names the workspace settings, and still reads lines about columns that are gone", async () => {
    await service.updateWorkspace(me, { name: "Home", timeZone: "UTC", color: "teal", picture: "data:image/jpeg;base64,/9j/AAAA" });
    const [event] = await list();
    expect(event.items.flatMap((item) => item.lines)).toEqual([
      { label: "Workspace name", before: "Test", after: "Home" },
      { label: "Time zone", before: TZ, after: "UTC" },
      { label: "Colour", before: "Black and white", after: "Teal" },
      { label: "Picture", before: undefined, after: "Set" },
    ]);

    // Notification choices were part of these settings until they became personal.
    const { id: eventId } = await last();
    await db.insert(financeAuditChange).values({ eventId, table: "finance_settings", rowId: me, itemId: me, before: { notice_days: 7, notice_off: [] }, after: { notice_days: 14, notice_off: ["low"] } });
    const said = (await list())[0].items.flatMap((item) => item.lines);
    expect(said).toContainEqual({ label: "Notify ahead", before: "7 days", after: "14 days" });
    expect(said).toContainEqual({ label: "Notifications off", before: "None", after: "Running short" });
  });

  it("counts the transactions of a rename, and says what the payee is called besides", async () => {
    await flow({ counterparty: "Water company" });
    await service.saveRule(me, ruleSchema.parse({ match: "water", type: "expense", payee: "Water company" }));
    await service.savePayee(me, payeeDetailsSchema.parse({ name: "Water company", website: "water.example", bank: "Bank A" }));
    await service.renamePayee(me, renamePayeeSchema.parse({ from: "Water company", to: "SWM" }));
    expect(await lines(2)).toEqual([
      ["Renamed a payee", "Water company → SWM", "1 transaction"],
      ["Edited a payee", "Water company"],
    ]);
    expect((await list())[0].items.flatMap((item) => item.lines)).toContainEqual({ label: "Other names", before: undefined, after: "Water company" });
    // As many as there are, also when that is more than the list reads.
    const rows = Array.from({ length: 200 }, (_, n) => ({ date: "2025-03-01", description: `Line ${n}`, payee: "Shop", amount: "-1.00", target: { kind: "category", id: id.Groceries } }));
    await service.importTransactions(me, importSchema.parse({ accountId: id.Bank, rows }));
    await service.renamePayee(me, renamePayeeSchema.parse({ from: "Shop", to: "Store" }));
    expect(await lines(1)).toEqual([["Renamed a payee", "Shop → Store", "200 transactions"]]);
  });

  it("gives an opening balance its sign, wherever it is shown: overdrawn or owed is a minus", async () => {
    const open = async (name: string, kind: string, openingBalance: string) => {
      await service.createAccount(me, accountSchema.parse({ name, kind, currency: "EUR", openingBalance, openingDate: "2025-03-01" }));
      const logged = (await list())[0].items.flatMap((item) => item.lines).find((line) => line.label === "Amount")?.after;
      const { entries } = await queries.listEntries(me, { q: name }, { day: "2025-06-20" });
      const { rows } = await transactionsTable(me, { q: name }, "2025-06-20");
      expect([entries.length, rows.length]).toEqual([1, 2]);
      return [entries[0].total, (await queries.getEntry(me, entries[0].id, "2025-06-20"))!.total, rows[1][4], logged];
    };
    expect(await open("Full", "bank", "75.50")).toEqual([755000n, 755000n, "75.50", "€75.50"]);
    expect(await open("Overdrawn", "bank", "-75.50")).toEqual([-755000n, -755000n, "-75.50", "-€75.50"]);
    expect(await open("Borrowed", "loan", "75.50")).toEqual([-755000n, -755000n, "-75.50", "-€75.50"]);
  });

  it("puts bulk changes on one line, with what they share", async () => {
    const ids = [await flow({ description: "One" }), await flow({ description: "Two" }), await flow({ description: "Three" }), await flow({ description: "Four" })];
    const tagId = await service.saveTag(me, tagSchema.parse({ name: "Trip", color: "blue" }));
    await service.bulkTag(me, bulkTagSchema.parse({ ids, tagId }));
    await service.bulkSetCategory(me, bulkCategorySchema.parse({ ids, categoryId: id["Eating out"] }));
    await service.bulkTag(me, bulkTagSchema.parse({ ids: ids.slice(0, 1), tagId, remove: true }));
    await service.bulkDelete(me, bulkDeleteSchema.parse({ ids: ids.slice(0, 3) }));
    await service.restoreDeleted(me, (await last()).id);
    expect(await lines(5)).toEqual([
      ["Restored", "3 transactions", "One, Two, Three"],
      ["Deleted transactions", "3 transactions", "One, Two, Three"],
      ["Took a tag off", "One", "Tag Trip removed"],
      ["Changed the category", "4 transactions", "Category: Eating out · One, Two, Three and more"],
      ["Tagged", "4 transactions", "Tag: Trip · One, Two, Three and more"],
    ]);
  });

  it("reads for everything else that can be changed", async () => {
    const bill = await flow({ settled: false, accountId: "", counterparty: "Water company", amount: "89", description: "Water", dueDate: "2025-04-01" });
    const documentId = (await queries.getEntry(me, bill, "2025-06-20"))!.document!.id;
    await service.settleDocument(me, settleSchema.parse({ documentId, amount: "40", accountId: id.Bank, date: "2025-03-20" }));
    await service.recordTransfer(me, transferSchema.parse({ fromAccountId: id.Bank, toAccountId: id.Wallet, amount: "25", date: "2025-03-10", description: "ATM" }));
    await service.setBudget(me, budgetSchema.parse({ categoryId: id.Groceries, month: "2025-06-01", amount: "300" }));
    await service.setBudget(me, budgetSchema.parse({ categoryId: id.Groceries, month: "2025-06-01", amount: "250" }));
    await service.saveReconciliation(me, reconcileSchema.parse({ accountId: id.Wallet, date: "2025-03-31", balance: "25" }));
    await service.renamePayee(me, renamePayeeSchema.parse({ from: "Water company", to: "SWM" }));
    await service.addPayee(me, payeeDetailsSchema.parse({ name: "Landlord" }));
    await service.savePayee(me, payeeDetailsSchema.parse({ name: "Landlord", accountNumber: "NL11 BANK 0123 4567 89" }));
    await service.saveGoal(me, goalSchema.parse({ name: "Bike", targetAmount: "500", currency: "EUR", savedAmount: "50" }));
    await service.saveRule(me, ruleSchema.parse({ match: "shop", type: "expense", categoryId: id.Groceries }));
    const [{ id: rule }] = await db.select().from(financeRule).where(eq(financeRule.workspaceId, me));
    await service.setRuleEnabled(me, rule, false);
    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.9", date: "2025-06-01" }));
    await service.renameAccount(me, id.Wallet, "Purse");
    await service.setAccountArchived(me, id.Wallet, true);
    await logEvent(me, { id: me, name: "Test" }, "export", { what: "Transactions", format: "CSV" });
    expect(await lines(16)).toEqual([
      ["Downloaded data", "Transactions", "CSV"],
      ["Archived an account", "Purse"],
      ["Edited an account", "Purse", "Name Wallet → Purse"],
      ["Set an exchange rate", "USD", "1 USD = 0.9 EUR"],
      ["Turned a rule off", "shop"],
      ["Added a rule", "shop", "Expense"],
      ["Added a goal", "Bike", "€500.00"],
      ["Edited a payee", "Landlord", "Account number: •• 6789"],
      ["Added a payee", "Landlord"],
      ["Renamed a payee", "Water company → SWM", "2 transactions"],
      ["Reconciled an account", "Purse", "Statement of Mar 31, 2025: €25.00"],
      ["Changed a budget", "Groceries", "Budget for June 2025 €300.00 → €250.00"],
      ["Changed a budget", "Groceries", "Budget for June 2025: €300.00"],
      ["Added a transaction", "ATM", "€25.00 · Bank → Wallet"],
      ["Recorded a payment", "Paid: Water", "€40.00"],
      ["Added a transaction", "Water", "€89.00 · Groceries"],
    ]);
  });

  it("names the categories a recurring item is split over", async () => {
    const plan = { type: "expense", name: "Stream", currency: "EUR", frequency: "monthly", nextDate: "2025-07-01" };
    const item = await service.saveRecurring(me, recurringSchema.parse({ ...plan, amount: "9.99", categoryId: id.Subscriptions }));
    const splits = [{ categoryId: id.Subscriptions, amount: "9.99" }, { categoryId: id["Fees & charges"], amount: "0.09" }];
    await service.saveRecurring(me, recurringSchema.parse({ ...plan, amount: "10.08", splits }), item);
    const [event] = await list({ item });
    const detail = await queries.getAuditEvent(me, event.id, 1, standardFormat);
    expect(detail!.items[0].lines).toEqual([
      { label: "Amount", before: "€9.99", after: "€10.08" },
      { label: "Split", before: undefined, after: "Subscriptions €9.99, Fees & charges €0.09" },
    ]);
  });

  it("counts an import by its transactions, however many there are", async () => {
    const rows = Array.from({ length: 200 }, (_, n) => ({ date: "2025-03-01", description: `Line ${n}`, payee: `Payee ${n}`, amount: "-1.00", target: { kind: "category", id: id.Groceries } }));
    await service.importTransactions(me, importSchema.parse({ accountId: id.Bank, rows }));
    const [event] = await list();
    expect([event.total, eventTitle(event), eventSummary(event, standardFormat).name]).toEqual([200, "Imported transactions", "Bank"]);

    // Its own page has all of them, each once.
    const names = new Set<string>();
    const first = (await queries.getAuditEvent(me, event.id, 1, standardFormat))!;
    for (let page = 1; page <= first.pages; page++) for (const item of (await queries.getAuditEvent(me, event.id, page, standardFormat))!.items) if (item.type === "transaction") names.add(item.name);
    expect([first.pages, names.size]).toEqual([4, 200]);
    expect((await queries.getAuditEvent(me, event.id, 99, standardFormat))!.page).toBe(4);
  });

  it("keeps names of what is gone, and amounts in the currency of the day", async () => {
    await service.createAccount(me, accountSchema.parse({ name: "Pets", kind: "expense", icon: "🐾" }));
    const [pets] = await db.select().from(financeAccount).where(eq(financeAccount.name, "Pets")).orderBy(desc(financeAccount.createdAt)).limit(1);
    await service.setBudget(me, budgetSchema.parse({ categoryId: pets.id, month: "2025-06-01", amount: "30" }));
    const entry = await flow({ categoryId: pets.id });
    await flow({}, entry);
    await service.setBudget(me, budgetSchema.parse({ categoryId: pets.id, month: "2025-06-01", amount: "" }));
    await service.deleteAccount(me, pets.id);
    await service.setBudget(me, budgetSchema.parse({ categoryId: id.Groceries, month: "2025-06-01", amount: "100" }));
    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.5", date: "2025-06-01" }));
    await updateBaseCurrency(me, { baseCurrency: "USD" });
    const said = await lines(20);
    expect(said).toContainEqual(["Edited a transaction", "Shop", "Category Pets → Groceries"]);
    expect(said).toContainEqual(["Changed a budget", "Groceries", "Budget for June 2025: €100.00"]);
    expect(said[0][0]).toBe("Changed the base currency");
    const [event] = await list();
    const budget = event.items.find((item) => item.name === "Groceries")!;
    expect(budget.lines).toEqual([{ label: "Budget for June 2025", before: "€100.00", after: "$200.00" }]);
  });
});

describe("filters", () => {
  it("finds by person, action, subject, text and day", async () => {
    const ann = await newWorkspace({ timeZone: TZ });
    vi.setSystemTime("2025-06-20T15:00:00Z");
    await asActor({ id: ann, name: "Ann" }, () => flow({ description: "By Ann", counterparty: "Kersten" }));
    const mine = await asActor({ id: me, name: "Me" }, () => flow({ description: "By me", categoryId: id["Eating out"] }));
    await asActor({ id: me, name: "Me" }, () => service.deleteEntry(me, mine));
    await asActor({ id: me, name: "Me" }, () => service.renameAccount(me, id.Wallet, "Purse"));
    await asActor({ id: me, name: "Me" }, () => service.renameAccount(me, id.Groceries, "Food"));
    const names = async (filters: object) => (await list(filters)).map((event) => eventSummary(event, standardFormat).name);

    expect(await names({ who: ann })).toEqual(["By Ann"]);
    expect(await names({ who: me, action: "deleted" })).toEqual(["By me"]);
    expect(await names({ q: "kersten" })).toEqual(["By Ann"]);
    // By the name it had before.
    expect(await names({ q: "wallet", action: "changed" })).toEqual(["Purse"]);
    expect(await names({ q: "100%" })).toEqual([]);
    expect(await names({ type: "category" })).toEqual(["Food"]);
    expect(await names({ type: "account", action: "changed" })).toEqual(["Purse"]);
    expect(await names({ type: "transaction", who: me })).toEqual(["By me", "By me"]);
    // Done outside the app, or before anyone was signed in.
    expect((await names({ who: "none" })).length).toBeGreaterThan(0);
    expect((await queries.auditPeople(me)).map((one) => one.label)).toEqual(["Ann", "Me", "Not known"]);

    await service.restoreDeleted(me, (await list({ action: "deleted" }))[0].id);
    expect((await list({ type: "transaction", action: "restored" })).length).toBe(1);
    expect(await list({ type: "tag", action: "restored" })).toEqual([]);
  });

  it("takes a day as it is on your clock", async () => {
    const at = (await last()).at;
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(at);
    const before = new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const all = (await list()).length;
    expect((await list({ from: day, to: day })).length).toBe(all);
    expect(await list({ to: before })).toEqual([]);
    // Half a world away it was another day.
    const there = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Kiritimati" }).format(at);
    expect((await queries.listAudit(me, { from: there, to: there }, "Pacific/Kiritimati", standardFormat)).total).toBe(all);
  });

  it("reads them from the address, and ignores what makes no sense", () => {
    expect(parseAuditFilters({ q: " rent ", type: "tag", action: "changed", from: "2025-06-30", to: "2025-06-01", page: "2" })).toEqual({
      q: "rent", who: undefined, type: "tag", action: "changed", from: "2025-06-01", to: "2025-06-30", item: undefined, page: 2,
    });
    expect(parseAuditFilters(new URLSearchParams("type=toString&action=x&from=yesterday&page=-1"))).toMatchObject({ type: undefined, action: undefined, from: undefined, page: 1 });
  });

  it("turns pages, newest first", async () => {
    const tagId = await service.saveTag(me, tagSchema.parse({ name: "T0", color: "blue" }));
    for (let n = 1; n <= 55; n++) await service.saveTag(me, tagSchema.parse({ name: `T${n}`, color: "blue" }), tagId);
    const first = await queries.listAudit(me, { type: "tag" }, TZ, standardFormat);
    const second = await queries.listAudit(me, { type: "tag", page: 2 }, TZ, standardFormat);
    expect([first.total, first.pages, first.events.length, second.events.length]).toEqual([56, 2, 50, 6]);
    expect(first.events[0].items[0].lines[0].after).toBe("T55");
    expect(eventTitle(second.events.at(-1)!)).toBe("Added a tag");
  });
});

describe("one item", () => {
  it("shows a bill with its payments, and nothing of others", async () => {
    const bill = await flow({ settled: false, accountId: "", counterparty: "Water company", amount: "89", description: "Water", dueDate: "2025-04-01" });
    await flow({ description: "Something else" });
    const documentId = (await queries.getEntry(me, bill, "2025-06-20"))!.document!.id;
    const payment = await service.settleDocument(me, settleSchema.parse({ documentId, amount: "40", accountId: id.Bank, date: "2025-03-20" }));
    await flow({ settled: false, accountId: "", counterparty: "Water company", amount: "89", description: "Water", dueDate: "2025-04-15" }, bill);
    const { events, more } = await queries.itemHistory(me, bill, standardFormat);
    expect(more).toBe(false);
    expect(events.map((event) => [event.action, ...event.items.map(itemSummary)])).toEqual([
      ["transaction.edit", "Due Apr 1, 2025 → Apr 15, 2025"],
      ["bill.pay", "€40.00"],
      ["transaction.add", "€89.00 · Groceries"],
    ]);

    // A payment undone stays part of it.
    await service.deleteEntry(me, String(payment));
    expect((await list({ item: bill })).map((event) => event.action)).toEqual(["transaction.delete", "transaction.edit", "bill.pay", "transaction.add"]);
    // Once deleted it is still in the log, under the same address.
    await service.deleteEntry(me, bill);
    expect((await list({ item: bill })).map((event) => event.action)).toEqual(["transaction.delete", "transaction.delete", "transaction.edit", "bill.pay", "transaction.add"]);
    expect(await queries.auditItemName(me, bill)).toBe("Water");
  });

  it("is only for the books it belongs to", async () => {
    const entry = await flow({});
    const event = await last();
    const other = await newWorkspace({ timeZone: TZ });
    expect(await queries.getAuditEvent(other, event.id, 1, standardFormat)).toBeUndefined();
    expect((await queries.itemHistory(other, entry, standardFormat)).events).toEqual([]);
    expect((await queries.listAudit(other, { item: entry }, TZ, standardFormat)).events).toEqual([]);
    expect(await queries.auditItemName(other, entry)).toBeUndefined();
    await expect(service.restoreDeleted(other, event.id)).rejects.toThrow();
  });

  it("goes on after your own backup is put back", async () => {
    const entry = await flow({ amount: "10" });
    const { files } = await backupFiles(me);
    const parts: Uint8Array[] = [];
    for await (const part of zipStream(files())) parts.push(part);
    const { backup, receipts } = await readBackup(memorySource(Buffer.concat(parts)));
    await flow({ amount: "15" }, entry);
    await restoreBackup(me, backup, receipts);
    await flow({ amount: "20" }, entry);
    const { events } = await queries.itemHistory(me, entry, standardFormat);
    expect(events.map((event) => [event.action, ...event.items.map(itemSummary)])).toEqual([
      ["transaction.edit", "Amount €10.00 → €20.00"],
      ["backup.restore", "Amount €15.00 → €10.00"],
      ["transaction.edit", "Amount €10.00 → €15.00"],
      ["transaction.add", "€10.00 · Groceries"],
    ]);
    const restore = (await list()).find((event) => event.action === "backup.restore")!;
    const { totals } = (await queries.getAuditEvent(me, restore.id, 1, standardFormat))!;
    expect(totals!.find((row) => row.table === "finance_entry")).toMatchObject({ before: 1, after: 1 });
  });
});

it("downloads a row for everything that changed, nothing left out", async () => {
  const rows = Array.from({ length: 150 }, (_, n) => ({ date: "2025-03-01", description: `Line ${n}`, payee: "Shop", amount: "-1.00", target: { kind: "category", id: id.Groceries } }));
  await service.importTransactions(me, importSchema.parse({ accountId: id.Bank, rows }));
  const entry = await flow({ amount: "100", description: "=1+1" });
  await flow({ amount: "120", description: "=1+1", notes: "Late" }, entry);
  await logEvent(me, { id: me, name: "Test" }, "access.signin", { device: "Firefox on Windows" });
  const [head, ...body] = (await auditTable(me, {}, TZ)).rows;
  expect(head).toEqual(["Date", "Time", "Who", "Action", "Type", "Name", "Its date", "What", "Before", "After", "Details"]);
  expect(body[0].slice(3)).toEqual(["Signed in", "", "", "", "", "", "", "Firefox on Windows"]);
  expect(body[1].slice(3)).toEqual(["Edited a transaction", "Transaction", "=1+1", "2025-03-10", "Amount", "€100.00", "€120.00", ""]);
  expect(body[2].slice(3, 10)).toEqual(["Edited a transaction", "Transaction", "=1+1", "2025-03-10", "Notes", undefined, "Late"]);
  expect(new Set(body.map((row) => row[5]).filter((name) => String(name).startsWith("Line "))).size).toBe(150);
  expect(body.every((row) => row.length === head.length)).toBe(true);
});
