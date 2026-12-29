/**
 * The money paths, run for real: inputs are parsed like the Server Actions parse them, and the
 * service writes to Postgres. Only storage, environment and logging are stand-ins.
 */
import { desc, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));
const storage = vi.hoisted(() => ({ deleted: [] as string[] }));
vi.mock("@/server/s3", () => ({
  bucket: "finance",
  storageEnabled: true,
  putObject: async () => {},
  deleteObject: async (_bucket: string, key: string) => void storage.deleted.push(key),
}));

import { financeAccount, financeAuditEvent, financeDocument, financeEntry, financeEntryTag, financeRule, financeTag, financeFile, financePosting, financeRecurring } from "@/db/schema";
import { fromUnits, toUnits } from "@/lib/money";
import {
  accountSchema,
  updateAccountSchema,
  applyRuleSchema,
  bulkCategorySchema,
  bulkDeleteSchema,
  bulkTagSchema,
  tagSchema,
  flowSchema,
  payeeDetailsSchema,
  type PayeeDetailsInput,
  importSchema,
  occurrenceSchema,
  rateSchema,
  reconcileSchema,
  recurringSchema,
  ruleSchema,
  settleSchema,
  transferSchema,
  type FlowInput,
} from "@/lib/schemas";
import { activity, payeeSummaries } from "@/server/activity";
import * as queries from "@/server/queries";
import { ruleAmounts, ruleChanges } from "@/server/rules";
import * as service from "@/server/service";
import { db } from "@/test/db";
import { newWorkspace } from "@/test/people";

/* ------------------------------ Helpers ------------------------------ */

let me: string;
let accounts: Record<string, string>;

async function accountIds(workspaceId: string) {
  const rows = await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, workspaceId));
  return Object.fromEntries(rows.map((row) => [row.name, row.id]));
}

async function openAccount(input: z.input<typeof accountSchema>) {
  const id = await service.createAccount(me, accountSchema.parse(input));
  accounts[input.name] = id;
  return id;
}

/** An expense of 10 from the bank on Groceries, unless told otherwise. */
function flow(input: Partial<FlowInput> = {}) {
  return flowSchema.parse({
    type: "expense",
    amount: "10",
    currency: "EUR",
    date: "2025-03-10",
    description: "Test",
    categoryId: accounts.Groceries,
    settled: true,
    accountId: accounts.Bank,
    ...input,
  });
}
const record = (input: Partial<FlowInput> = {}, entryId?: string) => service.recordFlow(me, flow(input), entryId);
const bill = (input: Partial<FlowInput> = {}) =>
  record({ settled: false, accountId: "", counterparty: "Water company", amount: "89", ...input });

const pay = (documentId: string, amount: string, date = "2025-03-20") =>
  service.settleDocument(me, settleSchema.parse({ documentId, amount, date, accountId: accounts.Bank }));

/** Debit-positive sum of an account's postings, as a plain number string. */
async function balance(name: string) {
  const rows = await db.select().from(financePosting).where(eq(financePosting.accountId, accounts[name]));
  return Number(fromUnits(rows.reduce((sum, row) => sum + toUnits(row.amount), 0n)));
}

async function lines(entryId: string) {
  const rows = await db
    .select({ account: financeAccount.name, amount: financePosting.amount, weight: financePosting.weight })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .where(eq(financePosting.entryId, entryId));
  return Object.fromEntries(rows.map((row) => [row.account, Number(row.amount)]));
}

const entriesOf = (workspaceId = me) => db.select().from(financeEntry).where(eq(financeEntry.workspaceId, workspaceId));
const documentsOf = () => db.select().from(financeDocument).where(eq(financeDocument.workspaceId, me));
const documentId = async () => (await documentsOf())[0].id;
const entry = async (id: string) => (await db.select().from(financeEntry).where(eq(financeEntry.id, id)))[0];

beforeEach(async () => {
  storage.deleted.length = 0;
  me = await newWorkspace({ timeZone: "Europe/Amsterdam" });
  accounts = await accountIds(me);
  await openAccount({ name: "Bank", kind: "bank", currency: "EUR" });
});

/** Whatever a test did, every entry must still balance. */
afterEach(async () => {
  const rows = await db.select().from(financePosting).where(eq(financePosting.workspaceId, me));
  const totals = new Map<string, bigint>();
  for (const row of rows) totals.set(row.entryId, (totals.get(row.entryId) ?? 0n) + toUnits(row.weight));
  expect([...totals.values()].filter((total) => total !== 0n)).toEqual([]);
  expect(totals.size).toBe((await entriesOf()).length);
});

/* ------------------------------ Recording ------------------------------ */

describe("recording", () => {
  it("writes an expense as category up, account down", async () => {
    const id = await record({ amount: "42.10" });
    expect((await entry(id)).kind).toBe("expense");
    expect(await lines(id)).toEqual({ Groceries: 42.1, Bank: -42.1 });
  });

  it("writes a split over its categories, and refuses one that doesn't add up", async () => {
    const splits = [
      { categoryId: accounts.Groceries, amount: "45" },
      { categoryId: accounts.Health, amount: "15" },
    ];
    const id = await record({ amount: "60", splits });
    expect(await lines(id)).toEqual({ Groceries: 45, Health: 15, Bank: -60 });

    // The form's schema catches this; the service checks again for calls that skip it.
    const wrong = { ...flow({ amount: "60", splits }), amount: "70" };
    await expect(service.recordFlow(me, wrong)).rejects.toThrow(/add up/);
  });

  it("writes income as account up, category down", async () => {
    const id = await record({ type: "income", amount: "100", categoryId: accounts.Salary });
    expect(await lines(id)).toEqual({ Bank: 100, Salary: -100 });
  });

  it("moves money in a transfer without touching a category", async () => {
    const id = await service.recordTransfer(
      me,
      transferSchema.parse({ fromAccountId: accounts.Bank, toAccountId: accounts.Cash, amount: "25", date: "2025-03-10", description: "ATM" }),
    );
    expect(await lines(id)).toEqual({ Bank: -25, Cash: 25 });
  });

  it("keeps both amounts of a foreign expense and balances in its currency", async () => {
    const id = await record({ amount: "100", currency: "USD", accountAmount: "92" });
    const rows = await db.select().from(financePosting).where(eq(financePosting.entryId, id));
    expect(rows.map((row) => [row.currency, Number(row.amount), Number(row.weight)]).sort()).toEqual([
      ["EUR", -92, -100],
      ["USD", 100, 100],
    ]);
    await expect(record({ currency: "USD" })).rejects.toThrow(/amount in EUR/);
  });

  it("refuses money that has moved in the future, but not a bill dated ahead", async () => {
    await expect(record({ date: "2199-01-01" })).rejects.toThrow(/future/);
    await expect(bill({ date: "2199-01-01" })).resolves.toBeTruthy();
  });

  it("refuses another person's accounts", async () => {
    const theirs = await accountIds(await newWorkspace({ timeZone: "Europe/Amsterdam" }));
    await expect(record({ categoryId: theirs.Groceries })).rejects.toThrow(/does not exist/);
    await expect(record({ accountId: theirs.Cash })).rejects.toThrow(/does not exist/);
    expect(await entriesOf()).toHaveLength(0);
  });

  it("applies a rule's payee to new transactions only", async () => {
    await service.saveRule(me, ruleSchema.parse({ match: "market", type: "expense", payee: "City Market" }));
    const id = await record({ counterparty: "MARKET 0042" });
    expect((await entry(id)).counterparty).toBe("City Market");
    await record({ counterparty: "market again" }, id);
    expect((await entry(id)).counterparty).toBe("market again");
  });
});

/* -------------------------------- Bills -------------------------------- */

describe("bills and invoices", () => {
  it("counts the cost when the bill arrives and the money when it is paid", async () => {
    const id = await bill();
    expect(await lines(id)).toEqual({ Groceries: 89, Payables: -89 });
    expect(await balance("Bank")).toBe(0);

    await pay(await documentId(), "50");
    expect(await balance("Payables")).toBe(-39);
    expect(await balance("Bank")).toBe(-50);
    expect(await balance("Groceries")).toBe(89);
  });

  it("refuses to pay more than is open, or before the bill's date", async () => {
    await bill();
    const id = await documentId();
    await expect(pay(id, "89.01")).rejects.toThrow(/still unpaid/);
    await expect(pay(id, "10", "2025-03-09")).rejects.toThrow(/can’t be paid before/);
    await pay(id, "89");
    await expect(pay(id, "0.01")).rejects.toThrow(/already settled/);
  });

  it("reopens the bill when a payment is deleted", async () => {
    await bill();
    const payment = await pay(await documentId(), "89");
    await service.deleteEntry(me, payment);
    expect(await balance("Payables")).toBe(-89);
    expect(await documentsOf()).toHaveLength(1);
  });

  it("takes the payments and files along when the bill is deleted", async () => {
    const [file] = await db
      .insert(financeFile)
      .values({ workspaceId: me, bucket: "finance", key: `${me}/receipt`, name: "receipt.pdf", contentType: "application/pdf", size: 1 })
      .returning();
    const id = await bill({ fileIds: [file.id] });
    await pay(await documentId(), "50");

    await service.deleteEntry(me, id);
    expect(await entriesOf()).toHaveLength(0);
    expect(await documentsOf()).toHaveLength(0);
    // Put away, so it can come back with the bill.
    const [kept] = await db.select().from(financeFile).where(eq(financeFile.id, file.id));
    expect([kept.deletedAt, storage.deleted]).toEqual([expect.any(Date), []]);
  });

  it("holds an edited bill to what has been paid on it", async () => {
    const id = await bill();
    await pay(await documentId(), "50");
    const edit = { settled: false, accountId: "", counterparty: "Water company" };
    await expect(record({ ...edit, amount: "40" }, id)).rejects.toThrow(/already paid/);
    await expect(record({ ...edit, amount: "89", date: "2025-03-21" }, id)).rejects.toThrow(/payment on/i);
    await expect(record({ amount: "89" }, id)).rejects.toThrow(/Payments are recorded/);

    await record({ ...edit, amount: "60" }, id);
    expect(await balance("Payables")).toBe(-10);
  });

  it("drops the bill when an unpaid one is edited into a paid expense", async () => {
    const id = await bill();
    await record({ amount: "89" }, id);
    expect((await entry(id)).kind).toBe("expense");
    expect(await documentsOf()).toHaveLength(0);
    expect(await balance("Payables")).toBe(0);
  });

  it("mirrors all of it for an invoice", async () => {
    await record({ type: "income", settled: false, accountId: "", counterparty: "Client", categoryId: accounts.Salary, amount: "500" });
    expect(await balance("Receivables")).toBe(500);
    await pay(await documentId(), "200");
    expect(await balance("Receivables")).toBe(300);
    expect(await balance("Bank")).toBe(200);
  });
});

/* ------------------------------- Refunds ------------------------------- */

describe("a card's fee on a bill", () => {
  const TODAY = "2025-06-20";
  const fee = { cardFee: "0.90" };
  const settle = async (input: object = {}) =>
    service.settleDocument(me, settleSchema.parse({ documentId: await documentId(), amount: "100", date: "2025-03-20", accountId: accounts.Card, cardFee: true, ...input }));
  const feeOf = async (payment: string) => (await entriesOf()).filter((entry) => entry.feeOfId === payment);
  beforeEach(async () => {
    await openAccount({ name: "Card", kind: "prepaid", currency: "EUR", details: fee });
  });

  it("is an expense of its own, so the lists count what the reports do", async () => {
    const tag = await service.saveTag(me, tagSchema.parse({ name: "Trip", color: "blue" }));
    const id = await bill({ amount: "100", description: "Internet", tagIds: [tag] });
    const payment = await settle();
    expect(await lines(payment)).toEqual({ Payables: 100, Card: -100 });
    const [added] = await feeOf(payment);
    expect(added).toMatchObject({ kind: "expense", date: "2025-03-20", description: "Card fee: Internet", counterparty: null });
    expect(await lines(added.id)).toEqual({ "Fees & charges": 0.9, Card: -0.9 });
    expect(await balance("Card")).toBe(-100.9);

    const shown = (await queries.getEntry(me, id, TODAY))!;
    expect([shown.document!.status, shown.document!.outstanding, shown.total]).toEqual(["paid", 0n, 1_000_000n]);
    const payments = await queries.documentPayments(me, shown.document!.id);
    expect(payments.map((p) => [p.amount, p.fees.map((f) => [f.entryId, f.units, f.currency])])).toEqual([[1_000_000n, [[added.id, 9000n, "EUR"]]]]);
    const page = (await queries.getEntry(me, added.id, TODAY))!;
    expect([page.feeOf, page.tags.map((t) => t.name)]).toEqual([{ entryId: id, description: "Internet" }, ["Trip"]]);

    const totals = await queries.entryTotals(me, {});
    const month = await queries.flows(me, "2025-03-01", "2025-03-31");
    expect([totals.spending.get("EUR"), month.expenses.get("EUR")]).toEqual([1_009_000n, 1_009_000n]);
    expect((await queries.entryTotals(me, { accountId: accounts["Fees & charges"] })).spending.get("EUR")).toBe(9000n);
  });

  it("is a share of each part paid, and in the card's currency of what the card was charged", async () => {
    await openAccount({ name: "Dollar card", kind: "bank", currency: "USD", details: { cardFee: "0.9" } });
    await bill({ amount: "100" });
    const [first] = await feeOf(await settle({ amount: "9.99" }));
    expect(await lines(first.id)).toEqual({ "Fees & charges": 0.09, Card: -0.09 });
    const [second] = await feeOf(await settle({ amount: "90.01", accountId: accounts["Dollar card"], accountAmount: "110" }));
    expect([second.currency, await lines(second.id)]).toEqual(["USD", { "Fees & charges": 0.99, "Dollar card": -0.99 }]);
    expect(await balance("Dollar card")).toBe(-110.99);
  });

  it("is only added when asked for, on a bill, from a card that has one, and when it is a cent or more", async () => {
    await bill({ amount: "100" });
    expect(await feeOf(await settle({ amount: "10", cardFee: false }))).toEqual([]);
    expect(await feeOf(await settle({ amount: "0.50" }))).toEqual([]);
    await expect(settle({ amount: "10", accountId: accounts.Bank })).rejects.toThrow("no card fee");
    // All or nothing: the payment isn't kept without its fee.
    expect(await balance("Bank")).toBe(0);

    const invoice = await record({ type: "income", categoryId: accounts.Salary, settled: false, accountId: "", counterparty: "Client", amount: "50" });
    const { id } = (await queries.getEntry(me, invoice, TODAY))!.document!;
    expect(await feeOf(await settle({ documentId: id, amount: "50" }))).toEqual([]);
  });

  it("goes with the payment and with the bill, and can go by itself", async () => {
    const id = await bill({ amount: "100" });
    const payment = await settle();
    await service.deleteEntry(me, payment);
    expect([(await entriesOf()).length, await balance("Card")]).toEqual([1, 0]);

    const again = await settle();
    const [added] = await feeOf(again);
    await service.deleteEntry(me, added.id);
    expect([await balance("Card"), await balance("Payables")]).toEqual([-100, 0]);

    await service.deleteEntry(me, again);
    const [last] = await feeOf(await settle());
    // The bill takes its fee along, which is selected too.
    await service.bulkDelete(me, bulkDeleteSchema.parse({ ids: [id, last.id] }));
    expect([await entriesOf(), await documentsOf(), await balance("Card")]).toEqual([[], [], 0]);
  });

  it("is on the bill's own category when there is none for fees", async () => {
    await service.deleteAccount(me, accounts["Fees & charges"]);
    await bill({ amount: "100" });
    const [added] = await feeOf(await settle());
    expect(await lines(added.id)).toEqual({ Groceries: 0.9, Card: -0.9 });
  });

  it("is known on import, as one amount with the payment or apart", async () => {
    await bill({ amount: "100" });
    await settle();
    const check = async (...amounts: string[]) =>
      (await service.previewImport(me, { accountId: accounts.Card, rows: amounts.map((amount) => ({ date: "2025-03-20", description: "ISP", payee: "", amount })) })).map((row) => row.duplicate);
    expect(await check("-100.90")).toEqual([true]);
    expect(await check("-100.00", "-0.90")).toEqual([true, true]);
    // Each answers for one row only.
    expect(await check("-100.90", "-100.90")).toEqual([true, false]);
    expect(await check("-100.00", "-100.90")).toEqual([true, false]);
    expect(await check("-100.80")).toEqual([false]);
  });
});

describe("refunds", () => {
  it("lowers what the category cost", async () => {
    const original = await record({ amount: "30" });
    await record({ type: "refund", amount: "10", refundOfId: original });
    expect(await balance("Groceries")).toBe(20);
    expect(await balance("Bank")).toBe(-20);
  });

  it("can't add up to more than the expense, from either side", async () => {
    const original = await record({ amount: "30" });
    await record({ type: "refund", amount: "20", refundOfId: original });
    await expect(record({ type: "refund", amount: "10.01", refundOfId: original })).rejects.toThrow(/left to refund/);
    await expect(record({ amount: "19" }, original)).rejects.toThrow(/already been refunded/);
    expect(await balance("Groceries")).toBe(10);
  });

  it("keeps the expense and its refunds fitting each other", async () => {
    const original = await record({ amount: "30", date: "2025-03-10" });
    await expect(record({ type: "refund", amount: "5", date: "2025-03-09", refundOfId: original })).rejects.toThrow(/before its expense/);
    const refund = await record({ type: "refund", amount: "5", date: "2025-03-12", refundOfId: original });
    await expect(record({ type: "refund", amount: "5", date: "2025-03-01" }, refund)).rejects.toThrow(/before its expense/);
    await expect(record({ amount: "30", date: "2025-03-13" }, original)).rejects.toThrow(/dated after that/);
    await expect(record({ amount: "30", currency: "USD", accountAmount: "28" }, original)).rejects.toThrow(/change the currency/);
    await expect(record({ type: "income", amount: "30", categoryId: accounts.Salary }, original)).rejects.toThrow(/has to stay one/);
    await record({ amount: "31", date: "2025-03-12" }, original);
    expect(await balance("Groceries")).toBe(26);
  });
});

/* -------------------------- Opening balances -------------------------- */

describe("opening balances", () => {
  beforeEach(async () => {
    await openAccount({ name: "Old", kind: "bank", currency: "EUR", openingBalance: "1000", openingDate: "2025-03-10" });
  });
  const openings = async () => (await entriesOf()).filter((row) => row.kind === "opening");

  it("opens with the stated balance", async () => {
    expect(await balance("Old")).toBe(1000);
  });

  it("keeps today's balance when an earlier expense was already part of it", async () => {
    await record({ accountId: accounts.Old, amount: "50", date: "2025-03-05" });
    expect(await balance("Old")).toBe(1000);
    expect((await openings())[0].date).toBe("2025-03-04");
  });

  it("moves the balance when it was not part of it", async () => {
    await record({ accountId: accounts.Old, amount: "50", date: "2025-03-05", inOpening: false });
    expect(await balance("Old")).toBe(950);
  });

  it("moves the balance for something recorded on the day of the balance itself, unless told otherwise", async () => {
    await record({ accountId: accounts.Old, amount: "50", date: "2025-03-10" });
    expect(await balance("Old")).toBe(950);
    await service.recordTransfer(
      me,
      transferSchema.parse({ fromAccountId: accounts.Old, toAccountId: accounts.Cash, amount: "25", date: "2025-03-10", description: "ATM" }),
    );
    expect([await balance("Old"), await balance("Cash")]).toEqual([925, 25]);
    await record({ accountId: accounts.Old, amount: "10", date: "2025-03-10", inOpening: true });
    expect(await balance("Old")).toBe(925);
  });

  it("goes back when that expense is deleted", async () => {
    const id = await record({ accountId: accounts.Old, amount: "50", date: "2025-03-05" });
    await service.deleteEntry(me, id);
    expect(await balance("Old")).toBe(1000);
    expect((await openings()).map((row) => row.date)).toEqual(["2025-03-10"]);
  });

  it("withdraws the statement when the opening itself is deleted", async () => {
    await service.deleteEntry(me, (await openings())[0].id);
    await record({ accountId: accounts.Old, amount: "50", date: "2025-03-05" });
    expect(await balance("Old")).toBe(-50);
    expect(await openings()).toHaveLength(0);
  });

  it("opens a card as money owed", async () => {
    await openAccount({ name: "Card", kind: "card", currency: "EUR", openingBalance: "200" });
    expect(await balance("Card")).toBe(-200);
  });
});

/* -------------------- Recurring, import, accounts --------------------- */

describe("recurring", () => {
  it("records an occurrence once and moves the schedule on", async () => {
    const recurringId = await service.saveRecurring(
      me,
      recurringSchema.parse({ type: "expense", name: "Rent", amount: "900", currency: "EUR", categoryId: accounts.Housing, frequency: "monthly", nextDate: "2025-01-31" }),
    );
    const occurrence = occurrenceSchema.parse({ recurringId, occurrence: "2025-01-31", amount: "900", currency: "EUR", categoryId: accounts.Housing, settled: true, accountId: accounts.Bank, date: "2025-01-31" });
    await service.recordOccurrence(me, occurrence);
    await expect(service.recordOccurrence(me, occurrence)).rejects.toThrow(/already recorded/);

    const [row] = await db.select().from(financeRecurring).where(eq(financeRecurring.id, recurringId));
    expect(row.nextDate).toBe("2025-02-28");
    expect(await balance("Bank")).toBe(-900);
  });

  it("stays on the 31st when it is edited in a short month", async () => {
    const rent = { type: "expense", name: "Rent", amount: "900", currency: "EUR", categoryId: accounts.Housing, frequency: "monthly", nextDate: "2025-01-31" } as const;
    const recurringId = await service.saveRecurring(me, recurringSchema.parse(rent));
    await service.skipOccurrence(me, { recurringId, occurrence: "2025-01-31" });
    const next = async () => (await db.select().from(financeRecurring).where(eq(financeRecurring.id, recurringId)))[0];
    await service.saveRecurring(me, recurringSchema.parse({ ...rent, amount: "950", nextDate: "2025-02-28" }), recurringId);
    await service.skipOccurrence(me, { recurringId, occurrence: "2025-02-28" });
    expect(await next()).toMatchObject({ nextDate: "2025-03-31", amount: "950.0000" });
    // A day picked by hand is the new day.
    await service.saveRecurring(me, recurringSchema.parse({ ...rent, nextDate: "2025-04-15" }), recurringId);
    expect((await next()).anchorDay).toBe(15);
  });

  it("takes back a skip, unless something happened since", async () => {
    const recurringId = await service.saveRecurring(
      me,
      recurringSchema.parse({ type: "expense", name: "Rent", amount: "900", currency: "EUR", categoryId: accounts.Housing, frequency: "monthly", nextDate: "2025-01-31" }),
    );
    const next = async () => (await db.select().from(financeRecurring).where(eq(financeRecurring.id, recurringId)))[0].nextDate;
    const record = (occurrence: string) =>
      service.recordOccurrence(me, occurrenceSchema.parse({ recurringId, occurrence, amount: "900", currency: "EUR", categoryId: accounts.Housing, settled: true, accountId: accounts.Bank, date: occurrence }));
    await service.skipOccurrence(me, { recurringId, occurrence: "2025-01-31" });
    await service.undoSkip(me, { recurringId, occurrence: "2025-01-31" });
    expect(await next()).toBe("2025-01-31");
    // Done once, and never for one that was recorded.
    await expect(service.undoSkip(me, { recurringId, occurrence: "2025-01-31" })).rejects.toThrow(/can't be undone/);
    await record("2025-01-31");
    await expect(service.undoSkip(me, { recurringId, occurrence: "2025-01-31" })).rejects.toThrow(/can't be undone/);
    await service.skipOccurrence(me, { recurringId, occurrence: "2025-02-28" });
    await record("2025-03-31");
    await expect(service.undoSkip(me, { recurringId, occurrence: "2025-02-28" })).rejects.toThrow(/can't be undone/);
    expect(await next()).toBe("2025-04-30");
  });

  it("puts the date back when the last one recorded is deleted", async () => {
    const recurringId = await service.saveRecurring(
      me,
      recurringSchema.parse({ type: "expense", name: "Rent", amount: "900", currency: "EUR", categoryId: accounts.Housing, frequency: "monthly", nextDate: "2025-01-31" }),
    );
    const next = async () => (await db.select().from(financeRecurring).where(eq(financeRecurring.id, recurringId)))[0].nextDate;
    const recordOn = (occurrence: string, date: string) =>
      service.recordOccurrence(me, occurrenceSchema.parse({ recurringId, occurrence, amount: "900", currency: "EUR", categoryId: accounts.Housing, settled: true, accountId: accounts.Bank, date }));
    const january = await recordOn("2025-01-31", "2025-02-02");
    const february = await recordOn("2025-02-28", "2025-03-01");
    await service.deleteEntry(me, january);
    expect(await next()).toBe("2025-03-31");
    await service.deleteEntry(me, february);
    expect(await next()).toBe("2025-02-28");
  });

  it("takes a different amount as its own only when asked to", async () => {
    const recurringId = await service.saveRecurring(
      me,
      recurringSchema.parse({ type: "expense", name: "Rent", amount: "900", currency: "EUR", categoryId: accounts.Housing, frequency: "monthly", nextDate: "2025-01-10" }),
    );
    const record = (occurrence: string, amount: string, updateAmount?: boolean) =>
      service.recordOccurrence(me, occurrenceSchema.parse({ recurringId, occurrence, amount, currency: "EUR", categoryId: accounts.Housing, updateAmount, settled: true, accountId: accounts.Bank, date: occurrence }));
    const amount = async () => (await db.select().from(financeRecurring).where(eq(financeRecurring.id, recurringId)))[0].amount;

    await record("2025-01-10", "950");
    expect(await amount()).toBe("900.0000");
    await record("2025-02-10", "975.50", true);
    expect(await amount()).toBe("975.5000");
    expect(await balance("Bank")).toBe(-1925.5);
  });

  it("records nothing after its end date", async () => {
    const recurringId = await service.saveRecurring(
      me,
      recurringSchema.parse({ type: "expense", name: "Course", amount: "20", currency: "EUR", categoryId: accounts.Housing, frequency: "monthly", nextDate: "2025-01-10", endDate: "2025-01-31" }),
    );
    await service.skipOccurrence(me, { recurringId, occurrence: "2025-01-10" });
    const late = occurrenceSchema.parse({ recurringId, occurrence: "2025-02-10", amount: "20", currency: "EUR", categoryId: accounts.Housing, settled: true, accountId: accounts.Bank, date: "2025-02-10" });
    await expect(service.recordOccurrence(me, late)).rejects.toThrow(/has ended/);
  });

  describe("split over categories", () => {
    const parts = (housing: string, fee: string) => [
      { categoryId: accounts.Housing, amount: housing },
      { categoryId: accounts["Fees & charges"], amount: fee },
    ];
    const plan = (input: object = {}) =>
      recurringSchema.parse({ type: "expense", name: "Stream", amount: "10.08", currency: "EUR", splits: parts("9.99", "0.09"), frequency: "monthly", nextDate: "2025-01-10", ...input });
    const saved = async (id: string) => (await db.select().from(financeRecurring).where(eq(financeRecurring.id, id)))[0];
    const pay = (recurringId: string, occurrence: string, input: object) =>
      service.recordOccurrence(me, occurrenceSchema.parse({ recurringId, occurrence, currency: "EUR", settled: true, accountId: accounts.Bank, date: occurrence, ...input }));

    it("is kept, and recorded as it is then", async () => {
      const id = await service.saveRecurring(me, plan());
      expect(await saved(id)).toMatchObject({ amount: "10.0800", categoryId: accounts.Housing, splits: parts("9.9900", "0.0900") });
      expect((await queries.getRecurring(me, id)).categories.map((c) => c.name)).toEqual(["Housing", "Fees & charges"]);
      const entryId = await pay(id, "2025-01-10", { amount: "10.08", splits: parts("9.99", "0.09") });
      expect(await lines(entryId)).toEqual({ Bank: -10.08, Housing: 9.99, "Fees & charges": 0.09 });

      // Back to one category.
      await service.saveRecurring(me, plan({ splits: [], categoryId: accounts.Housing, nextDate: "2025-02-10" }), id);
      expect(await saved(id)).toMatchObject({ categoryId: accounts.Housing, splits: null });
    });

    it("takes over another amount and split only when asked to", async () => {
      const id = await service.saveRecurring(me, plan({ amount: "9.99", splits: [], categoryId: accounts.Housing }));
      const withFee = { amount: "10.08", splits: parts("9.99", "0.09") };
      await pay(id, "2025-01-10", withFee);
      expect(await saved(id)).toMatchObject({ amount: "9.9900", splits: null });
      await pay(id, "2025-02-10", { ...withFee, updateAmount: true });
      expect(await saved(id)).toMatchObject({ amount: "10.0800", splits: parts("9.9900", "0.0900"), nextDate: "2025-03-10" });
      await pay(id, "2025-03-10", { amount: "12", categoryId: accounts.Groceries, updateAmount: true });
      expect(await saved(id)).toMatchObject({ amount: "12.0000", categoryId: accounts.Groceries, splits: null });
    });

    it("gives a new price to the first line, as long as something is left for it", async () => {
      const id = await service.saveRecurring(me, plan());
      await service.setRecurringAmount(me, id, "12.50");
      expect(await saved(id)).toMatchObject({ amount: "12.5000", splits: parts("12.4100", "0.0900") });
      await expect(service.setRecurringAmount(me, id, "0.09")).rejects.toThrow(/Edit the split/);
      expect((await saved(id)).amount).toBe("12.5000");
    });

    it("refuses lines that don't add up, one line, a category twice and one of the other type", async () => {
      expect(() => plan({ amount: "10" })).toThrow(/add up to/);
      expect(() => plan({ splits: parts("10.08", "1").slice(0, 1) })).toThrow(/second line/);
      expect(() => plan({ splits: [...parts("9.99", "0.05"), parts("0.04", "0")[0]] })).toThrow(/Already on another line/);
      expect(() => plan({ splits: [] })).toThrow(/Choose a category/);
      expect(() => plan({ amount: "10.085", splits: parts("9.99", "0.095") })).toThrow();
      const income = [parts("9.99", "0.09")[0], { categoryId: accounts.Salary, amount: "0.09" }];
      await expect(service.saveRecurring(me, plan({ splits: income }))).rejects.toThrow();
    });

    it("keeps every category it uses from being deleted, and knows an archived one", async () => {
      const id = await service.saveRecurring(me, plan());
      const fees = accounts["Fees & charges"];
      await expect(service.deleteAccount(me, fees)).rejects.toThrow();
      await db.update(financeAccount).set({ archivedAt: new Date() }).where(eq(financeAccount.id, fees));
      await service.saveRecurring(me, plan({ name: "Stream HD" }), id);
      await expect(pay(id, "2025-01-10", { amount: "10.08", splits: parts("9.99", "0.09") })).rejects.toThrow(/archived/);
    });
  });
});

describe("bank import", () => {
  const rows = (second: string) =>
    importSchema.parse({
      accountId: accounts.Bank,
      rows: [
        { date: "2025-03-01", description: "Shop", payee: "Shop", amount: "-12.00", target: { kind: "category", id: accounts.Groceries } },
        { date: "2025-03-02", description: "Pay", payee: "Work", amount: "100.00", target: { kind: "category", id: second } },
      ],
    });

  it("records every row", async () => {
    await service.importTransactions(me, rows(accounts.Salary));
    expect(await balance("Bank")).toBe(88);
  });

  it("lists every imported row once, over all pages", async () => {
    // One moment and one day for all of them: nothing but the id tells their order.
    const many = Array.from({ length: 400 }, (_, i) => ({ date: "2025-03-01", description: `Row ${i}`, payee: "", amount: "-1.00", target: { kind: "category" as const, id: accounts.Groceries } }));
    await service.importTransactions(me, importSchema.parse({ accountId: accounts.Bank, rows: many }));
    const shown: string[] = [];
    for (let page = 1; page <= 8; page++) shown.push(...(await queries.listEntries(me, { page }, { day: "2025-06-20" })).entries.map((e) => e.id));
    expect(new Set(shown).size).toBe(400);
  });

  it("records nothing when one row is wrong", async () => {
    // An expense category on money coming in.
    await expect(service.importTransactions(me, rows(accounts.Health))).rejects.toThrow(/cannot be used/);
    expect(await entriesOf()).toHaveLength(0);
  });
});

describe("accounts", () => {
  it("keeps an account that has transactions, and refuses to post on an archived one", async () => {
    await record();
    await expect(service.deleteAccount(me, accounts.Bank)).rejects.toThrow(/Archive it instead/);
    await service.setAccountArchived(me, accounts.Bank, true);
    await expect(record()).rejects.toThrow(/archived/);
  });

  it("still edits a transaction whose account and category were archived since", async () => {
    const expense = await record();
    const move = { fromAccountId: accounts.Bank, toAccountId: accounts.Cash, amount: "5", date: "2025-03-10", description: "ATM" };
    const transfer = await service.recordTransfer(me, transferSchema.parse(move));
    await service.setAccountArchived(me, accounts.Bank, true);
    await service.setAccountArchived(me, accounts.Groceries, true);
    await service.setAccountArchived(me, accounts.Health, true);
    await record({ description: "Corrected" }, expense);
    await service.recordTransfer(me, transferSchema.parse({ ...move, description: "Cash" }), transfer);
    expect([(await entry(expense)).description, (await entry(transfer)).description]).toEqual(["Corrected", "Cash"]);
    // Moving it to another archived one is choosing it anew.
    await expect(record({ categoryId: accounts.Health }, expense)).rejects.toThrow(/archived/);
    const options = await queries.accountOptions(me, { keep: [accounts.Bank] });
    expect(options.money.map((account) => account.name)).toEqual(["Bank (archived)", "Cash"]);
  });

  it("isn't deleted from under a recurring item", async () => {
    const recurring = { type: "expense", name: "Rent", amount: "9", currency: "EUR", categoryId: accounts.Housing, accountId: accounts.Bank, frequency: "monthly", nextDate: "2025-01-31" };
    await service.saveRecurring(me, recurringSchema.parse(recurring));
    await expect(service.deleteAccount(me, accounts.Bank)).rejects.toThrow(/uses this account/);
  });
});

/* --------------------------- Reconciliation --------------------------- */

describe("reconciliation", () => {
  const reconcile = (balance: string, date = "2025-03-31", pendingEntryIds: string[] = [], account = "Bank") =>
    service.saveReconciliation(me, reconcileSchema.parse({ accountId: accounts[account], date, balance, pendingEntryIds }));
  const history = () => queries.reconciliationHistory(me, accounts.Bank);

  it("saves only when the statement and the app agree", async () => {
    await record({ amount: "30" });
    await expect(reconcile("-29")).rejects.toThrow(/apart/);
    await reconcile("-30");
    expect(await history()).toMatchObject([{ date: "2025-03-31", off: 0n }]);
  });

  it("leaves out what the bank doesn't show yet, but only from this account and period", async () => {
    await record({ amount: "30" });
    const late = await record({ amount: "5", date: "2025-03-30" });
    const after = await record({ amount: "7", date: "2025-04-01" });
    await reconcile("-30", "2025-03-31", [late, after, "nonsense"]);
    expect((await history())[0].pendingEntryIds).toEqual([late]);
  });

  it("notices when history changes afterwards", async () => {
    const id = await record({ amount: "30" });
    await reconcile("-30");
    await record({ amount: "40" }, id);
    expect((await history())[0].off).toBe(toUnits("10"));
    // Checking the same date again replaces the record.
    await reconcile("-40");
    expect(await history()).toMatchObject([{ off: 0n }]);
  });

  it("offers what came after the last match, what was pending then, and what was added since", async () => {
    await record({ amount: "30", description: "Checked" });
    const pending = await record({ amount: "5", description: "Pending", date: "2025-03-30" });
    await reconcile("-30", "2025-03-31", [pending]);
    // Times are compared to the millisecond, which a test can outrun.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await record({ amount: "1", description: "Backdated" });
    await record({ amount: "2", description: "April", date: "2025-04-02" });
    const next = await queries.reconciliationFor(me, accounts.Bank, "2025-04-30");
    expect(next.lines.map((line) => line.description).sort()).toEqual(["April", "Backdated", "Pending"]);
    expect(next.balance).toBe(toUnits("-38"));
  });

  it("tells which changes put a check off, adding up to the difference", async () => {
    await openAccount({ name: "Other bank", kind: "bank", currency: "EUR" });
    const edited = await record({ amount: "30", description: "Edited" });
    const deleted = await record({ amount: "5", description: "Deleted" });
    const moved = await record({ amount: "7", description: "Moved to another account" });
    const later = await record({ amount: "11", description: "Moved past the statement" });
    const back = await record({ amount: "2", description: "Deleted and restored" });
    const pending = await record({ amount: "3", description: "Pending" });
    const same = await record({ amount: "4", description: "Only its notes" });
    const id = await reconcile("-59", "2025-03-31", [pending]);
    const why = () => queries.changesSinceCheck(me, accounts.Bank, id);
    expect(await why()).toEqual({ changes: [], unexplained: 0n });

    await record({ amount: "40", description: "Edited" }, edited);
    await record({ amount: "41", description: "Edited" }, edited);
    await service.deleteEntry(me, deleted);
    await record({ amount: "7", description: "Moved to another account", accountId: accounts["Other bank"] }, moved);
    await record({ amount: "11", description: "Moved past the statement", date: "2025-04-01" }, later);
    await service.deleteEntry(me, back);
    const [gone] = await db.select().from(financeAuditEvent).where(eq(financeAuditEvent.workspaceId, me)).orderBy(desc(financeAuditEvent.id)).limit(1);
    await service.restoreDeleted(me, gone.id);
    await record({ amount: "300", description: "Pending" }, pending);
    await record({ amount: "4", description: "Only its notes", notes: "New" }, same);
    await record({ amount: "1", description: "Added" });
    await record({ amount: "1", description: "Added, but later", date: "2025-04-02" });

    const { changes, unexplained } = await why();
    expect(changes.map((one) => [one.description, one.date, one.difference, one.event.action])).toEqual([
      ["Added", "2025-03-10", toUnits("-1"), "transaction.add"],
      ["Moved past the statement", "2025-04-01", toUnits("11"), "transaction.edit"],
      ["Moved to another account", "2025-03-10", toUnits("7"), "transaction.edit"],
      ["Deleted", "2025-03-10", toUnits("5"), "transaction.delete"],
      ["Edited", "2025-03-10", toUnits("-11"), "transaction.edit"],
    ]);
    expect(unexplained).toBe(0n);
    expect((await history())[0].off).toBe(toUnits("-11"));

    // What happened without the log is still part of the difference.
    await db.execute(sql`set session_replication_role = replica`);
    await db.execute(sql`update finance_posting set amount = amount + sign(amount) * 6, weight = weight + sign(weight) * 6 where entry_id = ${same}`);
    await db.execute(sql`set session_replication_role = origin`);
    expect((await why()).unexplained).toBe(toUnits("-6"));
  });

  it("takes a card's balance as money owed", async () => {
    await openAccount({ name: "Card", kind: "card", currency: "EUR" });
    await record({ accountId: accounts.Card, amount: "25" });
    await expect(reconcile("-25", "2025-03-31", [], "Card")).rejects.toThrow(/apart/);
    await reconcile("25", "2025-03-31", [], "Card");
  });

  it("belongs to the owner's money accounts only", async () => {
    await expect(reconcile("0", "2025-03-31", [], "Groceries")).rejects.toThrow(/does not exist/);
    const saved = await reconcile("0");
    const other = await newWorkspace({ timeZone: "Europe/Amsterdam" });
    await expect(service.deleteReconciliation(other, saved)).rejects.toThrow(/does not exist/);
    await expect(
      service.saveReconciliation(other, reconcileSchema.parse({ accountId: accounts.Bank, date: "2025-03-31", balance: "0" })),
    ).rejects.toThrow(/does not exist/);
  });
});

/* ----------------------------- Bulk editing --------------------------- */

describe("bulk editing", () => {
  const move = (ids: string[], name = "Health", user = me) =>
    service.bulkSetCategory(user, bulkCategorySchema.parse({ ids, categoryId: accounts[name] }));
  const tagOf = async (name: string) => {
    await service.saveTag(me, tagSchema.parse({ name, color: "blue" }));
    return (await db.select().from(financeTag).where(eq(financeTag.workspaceId, me))).find((t) => t.name === name)!.id;
  };
  const tagged = async (tagId: string) => (await db.select().from(financeEntryTag).where(eq(financeEntryTag.tagId, tagId))).length;

  it("moves single-category transactions and skips the rest", async () => {
    const plain = await record({ amount: "30" });
    const unpaid = await bill();
    const split = await record({
      amount: "3",
      splits: [
        { categoryId: accounts.Groceries, amount: "1" },
        { categoryId: accounts.Housing, amount: "2" },
      ],
    });
    const salary = await record({ type: "income", categoryId: accounts.Salary });
    expect(await move([plain, unpaid, split, salary])).toEqual({ changed: 2, skipped: 2 });
    expect(await balance("Health")).toBe(119);
    expect(await lines(split)).toEqual({ Groceries: 1, Housing: 2, Bank: -3 });
    expect(await balance("Bank")).toBe(-23);
  });

  it("takes refunds along when their expense moves, however it is moved", async () => {
    const original = await record({ amount: "30" });
    const refund = await record({ type: "refund", amount: "10", refundOfId: original });
    const where = async () => [await balance("Groceries"), await balance("Health"), await balance("Housing")];

    expect(await move([original])).toEqual({ changed: 1, skipped: 0 });
    expect(await where()).toEqual([0, 20, 0]);

    await record({ amount: "30", categoryId: accounts.Housing }, original);
    expect(await where()).toEqual([0, 0, 20]);

    await service.saveRule(me, ruleSchema.parse({ match: "Test", type: "expense", categoryId: accounts.Groceries }));
    const [{ id: ruleId }] = await db.select().from(financeRule).where(eq(financeRule.workspaceId, me));
    await service.applyRuleToPast(me, applyRuleSchema.parse({ ruleId, ids: [original] }));
    expect(await where()).toEqual([20, 0, 0]);
    expect(await lines(refund)).toEqual({ Groceries: -10, Bank: 10 });
  });

  it("leaves a refund that was put on another category", async () => {
    const original = await record({ amount: "30" });
    const refund = await record({ type: "refund", amount: "10", refundOfId: original, categoryId: accounts.Shopping });
    await move([original]);
    expect(await lines(refund)).toEqual({ Shopping: -10, Bank: 10 });
  });

  it("adds a tag once, and takes it off", async () => {
    const tagId = await tagOf("Trip");
    const ids = [await record(), await record()];
    const tag = (remove = false) => service.bulkTag(me, bulkTagSchema.parse({ ids, tagId, remove }));
    expect(await tag()).toEqual({ changed: 2, skipped: 0 });
    expect(await tag()).toEqual({ changed: 0, skipped: 2 });
    expect(await tagged(tagId)).toBe(2);
    await tag(true);
    expect(await tagged(tagId)).toBe(0);
  });

  it("deletes bills with their payments, even when both are selected", async () => {
    const id = await bill();
    const payment = await pay(await documentId(), "10");
    const other = await record();
    await service.bulkDelete(me, bulkDeleteSchema.parse({ ids: [id, payment, other] }));
    expect(await entriesOf()).toHaveLength(0);
    expect(await documentsOf()).toHaveLength(0);
  });

  it("leaves other people's transactions alone", async () => {
    const id = await record();
    const other = await newWorkspace({ timeZone: "Europe/Amsterdam" });
    const theirs = await accountIds(other);
    expect(await service.bulkDelete(other, bulkDeleteSchema.parse({ ids: [id] }))).toEqual({ changed: 0, skipped: 1 });
    await expect(move([id], "Health", other)).rejects.toThrow(/does not exist/);
    expect(await service.bulkSetCategory(other, bulkCategorySchema.parse({ ids: [id], categoryId: theirs.Health }))).toEqual({
      changed: 0,
      skipped: 1,
    });
    expect(await balance("Groceries")).toBe(10);
  });
});

describe("applying a rule to past transactions", () => {
  async function ruleFor(input: Partial<z.input<typeof ruleSchema>>) {
    await service.saveRule(me, ruleSchema.parse({ match: "market", type: "expense", ...input }));
    return (await db.select().from(financeRule).where(eq(financeRule.workspaceId, me)))[0].id;
  }

  it("changes only the chosen matches, and only once", async () => {
    const one = await record({ counterparty: "MARKET 1" });
    const two = await record({ description: "Market run" });
    await record({ description: "Elsewhere" });
    await record({ type: "income", categoryId: accounts.Salary, description: "market sale" });
    const ruleId = await ruleFor({ categoryId: accounts.Health, payee: "City Market" });
    const preview = async () => (await ruleChanges(db, me, ruleId, await ruleAmounts(me)))!.changes.map((change) => change.entryId).sort();
    expect(await preview()).toEqual([one, two].sort());

    await service.applyRuleToPast(me, applyRuleSchema.parse({ ruleId, ids: [one] }));
    expect(await lines(one)).toEqual({ Health: 10, Bank: -10 });
    expect((await entry(one)).counterparty).toBe("City Market");
    expect(await lines(two)).toEqual({ Groceries: 10, Bank: -10 });
    expect(await preview()).toEqual([two]);
  });

  it("renames the payee on a bill and keeps the amount floor", async () => {
    const big = await bill({ counterparty: "Market hall" });
    await record({ counterparty: "Market stall" });
    const ruleId = await ruleFor({ amountOver: "50", payee: "The Hall" });
    expect((await ruleChanges(db, me, ruleId, await ruleAmounts(me)))!.changes.map((change) => change.entryId)).toEqual([big]);
    await service.applyRuleToPast(me, applyRuleSchema.parse({ ruleId, ids: [big] }));
    expect((await documentsOf())[0].counterparty).toBe("The Hall");
  });

  it("weighs its amount in the base currency", async () => {
    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.5", date: "2025-01-01" }));
    const market = { counterparty: "Market hall", currency: "USD", accountAmount: "1" };
    await record({ ...market, amount: "90" });
    const big = await record({ ...market, amount: "110" });
    await record({ ...market, currency: "GBP", amount: "500" });
    const ruleId = await ruleFor({ amountOver: "50", payee: "The Hall" });
    expect((await ruleChanges(db, me, ruleId, await ruleAmounts(me)))!.changes.map((change) => change.entryId)).toEqual([big]);
    const [small, large] = await Promise.all(["90", "110"].map((amount) => record({ ...market, amount })));
    expect([(await entry(small)).counterparty, (await entry(large)).counterparty]).toEqual(["Market hall", "The Hall"]);
  });

  it("can't be saved twice", async () => {
    await ruleFor({ payee: "The Hall" });
    await expect(ruleFor({ payee: "The Hall" })).rejects.toThrow(/exact rule/);
  });

  it("changes nothing while the rule is off", async () => {
    await record({ counterparty: "Market" });
    const ruleId = await ruleFor({ payee: "The Hall" });
    const count = async () => (await ruleChanges(db, me, ruleId, await ruleAmounts(me)))!.changes.length;
    await service.setRuleEnabled(me, ruleId, false);
    expect(await count()).toBe(0);
    await expect(service.setRuleEnabled(await newWorkspace({ timeZone: "Europe/Amsterdam" }), ruleId, true)).rejects.toThrow();
    expect(await count()).toBe(0);
    await service.setRuleEnabled(me, ruleId, true);
    expect(await count()).toBe(1);
  });

  it("is not available for someone else's rule", async () => {
    const ruleId = await ruleFor({ payee: "X" });
    expect(await ruleChanges(db, await newWorkspace({ timeZone: "Europe/Amsterdam" }), ruleId, await ruleAmounts(me))).toBeUndefined();
  });
});

/* ------------------------- What the database holds ------------------------- */

describe("the database itself", () => {
  const cause = (error: { cause?: { message: string }; message: string }) => Promise.reject(new Error(error.cause?.message ?? error.message));

  it("refuses an entry that doesn't balance", async () => {
    const id = await record();
    const [line] = await db.select().from(financePosting).where(eq(financePosting.entryId, id));
    const change = db.update(financePosting).set({ amount: "99", weight: "99" }).where(eq(financePosting.id, line.id));
    await expect(change.execute().catch(cause)).rejects.toThrow(/does not balance/);
    await expect(db.delete(financePosting).where(eq(financePosting.id, line.id)).execute().catch(cause)).rejects.toThrow(/does not balance/);
    expect(await lines(id)).toEqual({ Groceries: 10, Bank: -10 });
  });

  it("refuses two names that differ only in capitals", async () => {
    const same = db.insert(financeAccount).values({ workspaceId: me, name: "BANK", kind: "bank", type: "asset", currency: "EUR" });
    await expect(same.execute().catch(cause)).rejects.toThrow(/finance_account_workspace_name_idx/);
  });
});

/* ------------------------------- Access ------------------------------- */

describe("access", () => {
  it("lets nobody else change or remove what is mine", async () => {
    await bill();
    const mine = await documentId();
    const [{ id: entryId }] = await entriesOf();
    const other = await newWorkspace({ timeZone: "Europe/Amsterdam" });
    const theirs = await accountIds(other);

    await expect(service.deleteEntry(other, entryId)).rejects.toThrow(/does not exist/);
    await expect(service.deleteDocument(other, mine)).rejects.toThrow(/does not exist/);
    await expect(
      service.settleDocument(other, settleSchema.parse({ documentId: mine, amount: "1", date: "2025-03-20", accountId: theirs.Cash })),
    ).rejects.toThrow(/does not exist/);
    await expect(service.recordFlow(other, flow({ categoryId: theirs.Groceries, accountId: theirs.Cash }), entryId)).rejects.toThrow(
      /does not exist/,
    );
    expect(await entriesOf()).toHaveLength(1);
  });
});

describe("account details", () => {
  it("names a bank account after its bank and adds one per currency", async () => {
    await openAccount({
      name: "",
      kind: "bank",
      currency: "SRD",
      openingBalance: "100",
      details: { institution: "Test Bank", accountNumber: "111", creditLimit: "500" },
      others: [{ currency: "USD", openingBalance: "5", accountNumber: "222" }],
    });
    const added = (await queries.listAccounts(me)).filter((a) => a.name.startsWith("Test Bank")).sort((a, b) => a.currency!.localeCompare(b.currency!));
    expect(added.map((a) => [a.name, a.currency, a.details])).toEqual([
      ["Test Bank Checking", "SRD", { institution: "Test Bank", accountNumber: "111" }],
      ["Test Bank Checking", "USD", { institution: "Test Bank", accountNumber: "222" }],
    ]);
  });

  it("turns a credit card into a prepaid card without moving its money", async () => {
    const id = await openAccount({ name: "Top-up card", kind: "card", currency: "USD", openingBalance: "10" });
    const owed = (await queries.listAccounts(me)).find((a) => a.id === id)!.balances.get("USD")!;
    await service.updateAccount(me, updateAccountSchema.parse({ id, name: "Top-up card", kind: "prepaid", details: { last4: "4242" } }));
    const card = (await queries.listAccounts(me)).find((a) => a.id === id)!;
    expect([card.type, card.balances.get("USD"), card.details]).toEqual(["asset", -owed, { last4: "4242" }]);
  });

  it("takes no full card number and no unrelated change of type", async () => {
    expect(accountSchema.safeParse({ name: "Card", kind: "card", currency: "USD", details: { last4: "4111111111111111" } }).success).toBe(false);
    const id = await openAccount({ name: "Wallet two", kind: "cash", currency: "SRD" });
    await expect(service.updateAccount(me, updateAccountSchema.parse({ id, name: "Wallet two", kind: "loan", details: {} }))).rejects.toThrow("type");
  });
});

describe("how a transfer reads in lists", () => {
  it("names the account it left first", async () => {
    await openAccount({ name: "Jar", kind: "cash", currency: "EUR" });
    await service.recordTransfer(me, transferSchema.parse({ fromAccountId: accounts.Bank, toAccountId: accounts.Jar, amount: "5", date: "2025-03-10", description: "Into the jar" }));
    const { entries } = await queries.listEntries(me, {}, { day: "2025-04-01" });
    expect(entries.find((e) => e.description === "Into the jar")?.accounts).toEqual(["Bank", "Jar"]);
  });
});

describe("payees added by hand", () => {
  it("lists them before use, refuses duplicates and follows a rename", async () => {
    const workspaceId = await newWorkspace({ timeZone: "Europe/Amsterdam" });
    await service.addPayee(workspaceId, payeeDetailsSchema.parse({ name: "Corner Shop", notes: "Cash only" }));
    expect((await queries.getPayee(workspaceId, "Corner Shop"))?.notes).toBe("Cash only");
    await expect(service.addPayee(workspaceId, payeeDetailsSchema.parse({ name: "corner shop" }))).rejects.toThrow(/already have/);
    expect(await queries.listPayees(workspaceId)).toMatchObject([{ name: "Corner Shop", entries: 0, added: true }]);
    expect(await queries.recentCounterparties(workspaceId)).toEqual([{ name: "Corner Shop", aliases: [] }]);
    await service.renamePayee(workspaceId, { from: "Corner Shop", to: "Corner Store" });
    expect((await queries.listPayees(workspaceId)).map((p) => p.name)).toEqual(["Corner Store"]);
    await service.deletePayee(workspaceId, { name: "Corner Store" });
    expect(await queries.listPayees(workspaceId)).toEqual([]);
  });

  it("are one payee whatever their capitals, and rules follow a rename", async () => {
    const first = await record({ counterparty: "Albert" });
    const second = await record({ counterparty: "ALBERT" });
    expect((await entry(second)).counterparty).toBe("Albert");
    await service.savePayee(me, payeeDetailsSchema.parse({ name: "albert", notes: "Corner of the square" }));
    await service.saveRule(me, ruleSchema.parse({ match: "ah to go", type: "expense", payee: "Albert" }));

    expect(await service.renamePayee(me, { from: "Albert", to: "ALBERT" })).toBe(2);
    expect(await service.renamePayee(me, { from: "ALBERT", to: "Albert Heijn" })).toBe(2);
    expect((await entry(first)).counterparty).toBe("Albert Heijn");
    expect(await queries.listPayees(me)).toMatchObject([{ name: "Albert Heijn", entries: 2 }]);
    expect((await queries.getPayee(me, "albert heijn"))?.notes).toBe("Corner of the square");
    const [rule] = await db.select().from(financeRule).where(eq(financeRule.workspaceId, me));
    expect(rule).toMatchObject({ match: "ah to go", payee: "Albert Heijn" });
  });

  it("keep a default that was archived since", async () => {
    const details = { name: "Shop", categoryId: accounts.Groceries, accountId: accounts.Bank };
    await service.savePayee(me, payeeDetailsSchema.parse(details));
    await service.setAccountArchived(me, accounts.Groceries, true);
    await service.savePayee(me, payeeDetailsSchema.parse({ ...details, notes: "Closed" }));
    expect(await queries.getPayee(me, "Shop")).toMatchObject({ categoryId: accounts.Groceries, notes: "Closed" });
    await expect(service.savePayee(me, payeeDetailsSchema.parse({ ...details, name: "Other" }))).rejects.toThrow(/archived/);
  });
});

describe("a payee's other names", () => {
  const save = (name: string, input: Partial<PayeeDetailsInput> = {}) => service.savePayee(me, payeeDetailsSchema.parse({ name, ...input }));
  const rename = (from: string, to: string) => service.renamePayee(me, { from, to });
  const aliases = async (name: string) => (await queries.getPayee(me, name))?.aliases;
  const row = { date: "2025-03-20", description: "Card payment", amount: "-5.00" };
  const preview = async (payee: string, input = {}) => (await service.previewImport(me, { accountId: accounts.Bank, rows: [{ ...row, payee, ...input }] }))[0];

  it("keep the old name after a rename, so a bank file finds the payee", async () => {
    await record({ counterparty: "GRNFLD 0042", categoryId: accounts.Health });
    await rename("GRNFLD 0042", "Greenfield");
    expect(await aliases("Greenfield")).toEqual(["GRNFLD 0042"]);
    expect(await preview("grnfld 0042")).toMatchObject({ payee: "Greenfield", categoryId: accounts.Health });
    // Imported, by a rule or by hand: it never becomes a second payee.
    await service.importTransactions(me, importSchema.parse({ accountId: accounts.Bank, rows: [{ ...row, payee: "GRNFLD 0042", tagIds: [], target: { kind: "category", id: accounts.Health } }] }));
    await record({ counterparty: "grnfld 0042" });
    expect(await queries.listPayees(me)).toMatchObject([{ name: "Greenfield", entries: 3 }]);
    expect(await queries.payeeAlsoCalled(me, "Grnfld 0042")).toBe("Greenfield");
    expect(await queries.payeeAlsoCalled(me, "Greenfield")).toBeUndefined();
  });

  it("go along with every rename and merge, without the name it has now", async () => {
    await record({ counterparty: "A" });
    await rename("A", "B");
    await rename("B", "C");
    expect(await aliases("C")).toEqual(["A", "B"]);
    await rename("C", "A");
    expect(await aliases("A")).toEqual(["B", "C"]);
    await rename("A", "a");
    expect(await aliases("a")).toEqual(["B", "C"]);
    await record({ counterparty: "Z" });
    await rename("a", "Z");
    expect(await aliases("Z")).toEqual(["B", "C", "a"]);
    expect(await queries.listPayees(me)).toMatchObject([{ name: "Z", entries: 2 }]);
  });

  it("find its transactions, and match the rules for either name", async () => {
    const id = await record({ counterparty: "Waterleiding", description: "March" });
    await save("Waterleiding", { aliases: "SWM\n swm \nWaterleiding\n\nW.L. Mij" });
    expect(await aliases("Waterleiding")).toEqual(["SWM", "W.L. Mij"]);
    const found = async (q: string) => (await queries.listEntries(me, { q }, { day: "2025-06-20" })).entries.map((e) => e.id);
    expect(await found("swm")).toEqual([id]);
    expect(await found("w.l.")).toEqual([id]);
    expect(await found("w_l")).toEqual([]);
    await service.saveRule(me, ruleSchema.parse({ match: "leiding", type: "expense", categoryId: accounts.Housing }));
    expect(await preview("SWM")).toMatchObject({ payee: "Waterleiding", categoryId: accounts.Housing });
    await service.saveRule(me, ruleSchema.parse({ match: "swm", type: "expense", categoryId: accounts.Health }));
    expect((await preview("SWM")).categoryId).toBe(accounts.Health);
  });

  it("can't be another payee's, nor a new payee's", async () => {
    await record({ counterparty: "Used" });
    await save("First", { aliases: "One" });
    await expect(save("Second", { aliases: "used" })).rejects.toThrow("You already have a payee called Used. Rename it to Second to merge the two.");
    await expect(save("Second", { aliases: "first" })).rejects.toThrow("already have a payee called First");
    await expect(save("Second", { aliases: "ONE" })).rejects.toThrow("ONE is already another name of First.");
    await expect(service.addPayee(me, payeeDetailsSchema.parse({ name: "one" }))).rejects.toThrow("one is another name of First.");
    await expect(rename("Used", "One")).rejects.toThrow("Rename it to First to merge");
    expect((await queries.listPayees(me)).map((p) => p.name)).toEqual(["First", "Used"]);
    // Taken off, the name is free again.
    await save("First");
    await rename("Used", "One");
    expect(await aliases("One")).toEqual(["Used"]);
  });

  it("keep both payees' details when merged, the one that stays first", async () => {
    await save("Old", { contact: "+597 555 0100", website: "old.example", bank: "Old Bank", accountNumber: "111", categoryId: accounts.Health, notes: "Ask for Kim" });
    await save("New", { website: "new.example", accountNumber: "222" });
    await rename("Old", "New");
    expect(await queries.getPayee(me, "New")).toMatchObject({
      aliases: ["Old"], contact: "+597 555 0100", website: "new.example", bank: null, accountNumber: "222", categoryId: accounts.Health, notes: "Ask for Kim",
    });
    expect(await queries.payTo(me)).toEqual({ new: { bank: null, accountNumber: "222" } });
  });

  it("only take a website that is one", () => {
    const website = (value: string) => payeeDetailsSchema.safeParse({ name: "X", website: value }).success;
    expect(["", "example.com", "https://www.example.com/a?b=1"].map(website)).toEqual([true, true, true]);
    expect(["+597 555 0100", "javascript:alert(1)", "me@example.com"].map(website)).toEqual([false, false, false]);
  });
});

describe("what the last transaction with a payee had", () => {
  const last = async (name: string) => (await queries.lastTimes(me))[name];

  it("is the latest one's category and account, for expenses and income apart", async () => {
    await record({ counterparty: "Shop", date: "2025-03-01", categoryId: accounts.Health, accountId: accounts.Cash });
    await record({ counterparty: "SHOP", date: "2025-03-05" });
    await record({ counterparty: "Shop", date: "2025-02-01", accountId: accounts.Cash });
    await record({ counterparty: "Shop", type: "income", categoryId: accounts.Salary, accountId: accounts.Cash });
    await record({ counterparty: "Shop", type: "refund", date: "2025-03-20", categoryId: accounts.Housing, accountId: accounts.Cash });
    expect(await last("shop")).toEqual({
      expense: { categoryId: accounts.Groceries, accountId: accounts.Bank, currency: "EUR" },
      income: { categoryId: accounts.Salary, accountId: accounts.Cash, currency: "EUR" },
    });
    expect(await queries.lastTimes(await newWorkspace())).toEqual({});
  });

  it("takes a bill's account from its payment, and the currency that was paid in", async () => {
    await bill({ date: "2025-03-01" });
    expect(await last("water company")).toEqual({ expense: { categoryId: accounts.Groceries } });
    await pay(await documentId(), "40");
    expect(await last("water company")).toEqual({ expense: { categoryId: accounts.Groceries, accountId: accounts.Bank, currency: "EUR" } });
    await record({ counterparty: "Stream", amount: "9.99", currency: "USD", accountAmount: "9" });
    expect((await last("stream"))?.expense).toMatchObject({ accountId: accounts.Bank, currency: "USD" });
  });

  it("has no category for a real split, but sees through the card's fee", async () => {
    const fees = accounts["Fees & charges"];
    await record({ counterparty: "Split", amount: "60", splits: [{ categoryId: accounts.Groceries, amount: "45" }, { categoryId: accounts.Health, amount: "15" }] });
    await record({ counterparty: "Abroad", amount: "10.09", splits: [{ categoryId: accounts.Health, amount: "10" }, { categoryId: fees, amount: "0.09" }] });
    await record({ counterparty: "Bank", categoryId: fees });
    expect((await last("split"))?.expense).toEqual({ accountId: accounts.Bank, currency: "EUR" });
    expect((await last("abroad"))?.expense?.categoryId).toBe(accounts.Health);
    expect((await last("bank"))?.expense?.categoryId).toBe(fees);
    const [row] = await service.previewImport(me, { accountId: accounts.Bank, rows: [{ date: "2025-04-01", description: "x", payee: "Abroad", amount: "-10.09" }] });
    expect(row.categoryId).toBe(accounts.Health);
  });

  it("was paid when: a transaction, or the bill whose payment it was", async () => {
    const paid = (name: string, type: "expense" | "income" = "expense", day = "2025-06-20") => queries.lastPaid(me, name, type, day);
    expect(await paid("Water company")).toBeUndefined();
    const id = await bill({ date: "2025-03-01" });
    expect(await paid("Water company")).toBeUndefined();
    await pay(await documentId(), "40", "2025-03-20");
    expect(await paid("water company")).toEqual({ entryId: id, date: "2025-03-20", amount: toUnits("40"), currency: "EUR" });
    expect(await paid("Water company", "income")).toBeUndefined();
    expect(await paid("Water company", "expense", "2025-03-19")).toBeUndefined();
    const split = await record({ counterparty: "Water company", date: "2025-04-01", amount: "60", splits: [{ categoryId: accounts.Groceries, amount: "45" }, { categoryId: accounts.Health, amount: "15" }] });
    expect(await paid("Water company")).toEqual({ entryId: split, date: "2025-04-01", amount: toUnits("60"), currency: "EUR" });
  });
});

describe("what the payee and tag lists add up", () => {
  it("takes a payee's total for this year, and a tag's latest use", async () => {
    await record({ counterparty: "Albert", amount: "10", date: "2025-03-01" });
    await record({ counterparty: "ALBERT", amount: "5", date: "2025-04-01" });
    await record({ counterparty: "Albert", amount: "7", date: "2024-12-31" });
    await record({ counterparty: "Albert", amount: "100", categoryId: accounts.Housing, date: "2025-02-01" });
    await service.saveTag(me, tagSchema.parse({ name: "Home", color: "blue" }));
    const [tag] = await queries.listTags(me);
    expect(tag).toMatchObject({ entries: 0, last: null });
    const tagged = await record({ counterparty: "Albert", amount: "1", date: "2025-05-05", tagIds: [tag.id] });

    const { lines } = await activity(me, { everything: true }, "EUR");
    expect(payeeSummaries(lines, "2025-06-01").get("albert")).toMatchObject({ type: "expense", year: toUnits("116") });
    expect((await queries.listTags(me))[0]).toMatchObject({ entries: 1, last: "2025-05-05" });
    expect(await queries.entryTagIds(me)).toEqual(new Map([[tagged, new Set([tag.id])]]));
  });
});

describe("payee details and tags", () => {
  it("keeps a payee's defaults through a rename and suggests its category on import", async () => {
    const workspaceId = await newWorkspace({ timeZone: "Europe/Amsterdam" });
    const account = await accountIds(workspaceId);
    const details = { name: "Corner Shop", categoryId: account.Groceries, accountId: account.Cash };
    await service.savePayee(workspaceId, payeeDetailsSchema.parse(details));
    await service.savePayee(workspaceId, payeeDetailsSchema.parse({ ...details, notes: "Closed Sundays" }));
    await service.renamePayee(workspaceId, { from: "Corner Shop", to: "Corner Store" });
    expect(await queries.payeeDefaults(workspaceId)).toEqual([{ name: "Corner Store", categoryId: account.Groceries, accountId: account.Cash }]);
    expect((await queries.getPayee(workspaceId, "Corner Store"))?.notes).toBe("Closed Sundays");
    const [preview] = await service.previewImport(workspaceId, {
      accountId: account.Cash,
      rows: [{ date: "2026-03-02", description: "x", payee: "corner store", amount: "-5.00" }],
    });
    expect(preview.categoryId).toBe(account.Groceries);
  });

  it("flags a transfer the other bank dated a few days apart on import", async () => {
    const workspaceId = await newWorkspace({ timeZone: "Europe/Amsterdam" });
    const account = await accountIds(workspaceId);
    const savings = await service.createAccount(workspaceId, accountSchema.parse({ name: "Jar", kind: "savings", currency: "EUR" }));
    const send = (date: string) =>
      service.recordTransfer(workspaceId, transferSchema.parse({ fromAccountId: account.Cash, toAccountId: savings, amount: "500", date, description: "To the jar" }));
    await send("2026-03-02");
    const row = (date: string, amount: string) => ({ date, description: "Transfer", payee: "", amount });
    const check = async (accountId: string, rows: ReturnType<typeof row>[]) =>
      (await service.previewImport(workspaceId, { accountId, rows })).map((r) => [r.duplicate, r.transferDate]);

    // It arrives two days after it left, once: the second 500 is new money.
    expect(await check(savings, [row("2026-03-04", "500"), row("2026-03-04", "500")])).toEqual([[true, "2026-03-02"], [false, undefined]]);
    // The row of the same day claims it first.
    expect(await check(savings, [row("2026-03-04", "500"), row("2026-03-02", "500")])).toEqual([[false, undefined], [true, undefined]]);
    // Too late, before it was sent, or the other way round: not the same money.
    expect(await check(savings, [row("2026-03-08", "500"), row("2026-03-01", "500"), row("2026-03-04", "-500")])).toEqual(Array(3).fill([false, undefined]));
    // Recorded on the day it arrived, the sending bank shows it earlier.
    expect(await check(account.Cash, [row("2026-02-27", "-500")])).toEqual([[true, "2026-03-02"]]);
  });

  it("refuses another person's category", async () => {
    const workspaceId = await newWorkspace({ timeZone: "Europe/Amsterdam" });
    const other = await accountIds(await newWorkspace({ timeZone: "Europe/Amsterdam" }));
    await expect(service.savePayee(workspaceId, payeeDetailsSchema.parse({ name: "X", categoryId: other.Groceries }))).rejects.toThrow();
  });
});

/* ------------------------------ What is shown ------------------------------ */

describe("figures add up", () => {
  /** 1 USD = 0.333333 EUR: a dollar is a third of a euro, so every conversion leaves a remainder. */
  async function dollarsAtAThird() {
    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.333333", date: "2025-01-01" }));
    const transport = await service.createAccount(me, accountSchema.parse({ name: "Trains", kind: "expense", icon: "🚆" }));
    for (const name of ["Dollars one", "Dollars two"]) await openAccount({ name, kind: "bank", currency: "USD", openingBalance: "100" });
    return transport;
  }

  it("converts each balance and each line to the cent, so totals are the sum of what is listed", async () => {
    const trains = await dollarsAtAThird();
    for (const categoryId of [accounts.Groceries, trains]) {
      await service.recordFlow(me, flow({ currency: "USD", accountId: accounts["Dollars one"], categoryId, amount: "1" }));
    }
    const rates = await queries.latestRates(me, "EUR");
    const spent = await queries.breakdownInBase(me, { from: "2025-03-01", to: "2025-03-31", type: "expense", by: "category" }, "EUR", rates);
    // 1 USD is 0.33 twice: 0.66, not the 0.67 that 2 USD would come to.
    expect([spent.items.map((item) => item.units), spent.total]).toEqual([[3300n, 3300n], 6600n]);
    const month = await queries.flows(me, "2025-03-01", "2025-03-31");
    expect(queries.toBase(month.expenses, "EUR", rates).total).toBe(spent.total);

    const money = (await queries.listAccounts(me)).filter((a) => a.name.startsWith("Dollars"));
    const each = money.map((a) => queries.toBase(a.balances, "EUR", rates).total);
    expect(queries.worthInBase(money, "EUR", rates).total).toBe(each[0] + each[1]);
    expect(each.every((units) => units % 100n === 0n)).toBe(true);
  });

  it("counts a split purchase as one transaction", async () => {
    const trains = await service.createAccount(me, accountSchema.parse({ name: "Trains", kind: "expense", icon: "🚆" }));
    const splits = [{ categoryId: accounts.Groceries, amount: "6" }, { categoryId: trains, amount: "4" }];
    await service.recordFlow(me, flow({ categoryId: "", splits }));
    const range = { from: "2025-03-01", to: "2025-03-31", type: "expense", by: "category" } as const;
    const spent = await queries.breakdownInBase(me, range, "EUR", new Map());
    expect([spent.entries, spent.items.map((item) => item.entries)]).toEqual([1, [1, 1]]);
  });

  it("never reads a thousands separator in a limit as a decimal point", async () => {
    const card = { name: "Card", kind: "card", currency: "USD" } as const;
    await expect(openAccount({ ...card, details: { creditLimit: "1,500" } })).rejects.toThrow("decimals");
    const id = await openAccount({ ...card, details: { creditLimit: "1.500,00" } });
    expect((await queries.listAccounts(me)).find((a) => a.id === id)!.details).toEqual({ creditLimit: "1500" });
    await expect(service.saveRule(me, ruleSchema.parse({ match: "x", type: "expense", amountOver: "1,500", payee: "Y" }))).rejects.toThrow("decimals");
  });

  it("keeps a percentage with a point, however it was typed", async () => {
    const id = await openAccount({ name: "Saver", kind: "savings", currency: "USD", details: { interestRate: "3,25" } });
    expect((await queries.listAccounts(me)).find((a) => a.id === id)!.details).toEqual({ interestRate: "3.25" });
  });
});

describe("account names", () => {
  it("may repeat across currencies only, and are shown with the currency then", async () => {
    const workspaceId = await newWorkspace({ timeZone: "Europe/Amsterdam" });
    const add = (currency: string, name = "Current") => service.createAccount(workspaceId, accountSchema.parse({ name, kind: "bank", currency }));
    const eur = await add("EUR");
    const usd = await add("USD", "current");
    await expect(add("USD")).rejects.toThrow("already have");
    await expect(service.createAccount(workspaceId, accountSchema.parse({ name: "Current", kind: "expense", icon: "🚆" }))).rejects.toThrow("already have");

    const other = await add("GBP", "Other");
    await service.renameAccount(workspaceId, other, "Current");
    await expect(service.renameAccount(workspaceId, usd, "Groceries")).rejects.toThrow("already have");

    await service.recordTransfer(workspaceId, transferSchema.parse({ fromAccountId: eur, toAccountId: usd, amount: "10", toAmount: "11", date: "2026-03-02", description: "Change" }));
    const { entries } = await queries.listEntries(workspaceId, {}, { day: "2026-03-02" });
    expect([entries[0].from, entries[0].to]).toEqual([["Current · EUR"], ["current · USD"]]);
  });

  it("adds one account per currency under one name", async () => {
    const workspaceId = await newWorkspace({ timeZone: "Europe/Amsterdam" });
    await service.createAccount(workspaceId, accountSchema.parse({ name: "Joint", kind: "bank", currency: "EUR", others: [{ currency: "USD" }] }));
    const added = (await queries.listAccounts(workspaceId)).filter((a) => a.name === "Joint");
    expect(added.map((a) => a.currency).sort()).toEqual(["EUR", "USD"]);
  });
});

describe("payee pictures", () => {
  const picture = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
  const details = { name: "Picture Shop", kind: "" as const, categoryId: "", accountId: "", accountNumber: "", notes: "" };

  it("is kept until taken away, and follows a rename or merge", async () => {
    await service.savePayee(me, payeeDetailsSchema.parse({ ...details, picture }));
    await service.savePayee(me, payeeDetailsSchema.parse(details));
    expect((await queries.getPayee(me, "picture shop"))?.picture).toBe(picture);

    await service.savePayee(me, payeeDetailsSchema.parse({ ...details, name: "Picture Store" }));
    await service.renamePayee(me, { from: "Picture Shop", to: "Picture Store" });
    expect((await queries.getPayee(me, "Picture Store"))?.picture).toBe(picture);
    expect(Object.keys(await queries.payeePictures(me))).toContain("picture store");

    await service.savePayee(me, payeeDetailsSchema.parse({ ...details, name: "Picture Store", picture: "" }));
    expect((await queries.getPayee(me, "Picture Store"))?.picture).toBeNull();
  });

  it("only takes a small JPEG", () => {
    for (const bad of ["data:image/svg+xml;base64,PHN2Zz4=", "https://example.com/a.jpg", `data:image/jpeg;base64,/9j/${"A".repeat(100_000)}`]) {
      expect(payeeDetailsSchema.safeParse({ ...details, picture: bad }).success).toBe(false);
    }
  });
});
