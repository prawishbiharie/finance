/** Restoring from the audit log: what was deleted comes back exactly as it was, or not at all. */
import { and, desc, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));
vi.mock("@/server/s3", () => ({ bucket: "finance", storageEnabled: true, putObject: async () => {}, deleteObject: async () => {} }));

import { financeAccount, financeAuditEvent, financeEntry, financeFile, financeGoal, financePayee, financeRule } from "@/db/schema";
import {
  accountSchema,
  budgetSchema,
  bulkDeleteSchema,
  flowSchema,
  goalSchema,
  occurrenceSchema,
  payeeDetailsSchema,
  rateSchema,
  reconcileSchema,
  recurringSchema,
  ruleSchema,
  settleSchema,
  tagSchema,
  transferSchema,
  type FlowInput,
} from "@/lib/schemas";
import { updateBaseCurrency } from "@/server/base-currency";
import { purgeDeletedFiles } from "@/server/files";
import * as queries from "@/server/queries";
import * as service from "@/server/service";
import { db } from "@/test/db";
import { newWorkspace } from "@/test/people";

let me: string;
let id: Record<string, string>;
let file: string;

/** Every row of the books, as the database has it. Lines go without their id: those of an opening balance are written anew. */
async function books() {
  const tables = ["workspace", "account", "recurring", "document", "entry", "posting", "reconciliation", "payee", "tag", "rate", "budget", "goal", "rule", "file"];
  const rows: Record<string, unknown[]> = {};
  for (const table of tables) {
    rows[table] = (await db.execute(sql`select to_jsonb(t) - 'updated_at' - ${table === "posting" ? "id" : ""}::text as row from ${sql.identifier(`finance_${table}`)} t where ${sql.identifier(table === "workspace" ? "id" : "workspace_id")} = ${me} order by to_jsonb(t)::text`)).rows;
  }
  for (const table of ["entry_tag", "attachment"]) {
    rows[table] = (await db.execute(sql`select to_jsonb(t) as row from ${sql.identifier(`finance_${table}`)} t where entry_id in (select id from finance_entry where workspace_id = ${me}) order by to_jsonb(t)::text`)).rows;
  }
  // By content: the rows of a table may come back in another order.
  return Object.fromEntries(Object.entries(rows).map(([table, list]) => [table, list.map((row) => JSON.stringify(row)).sort()]));
}

const lastEvent = async () => {
  const [event] = await db.select().from(financeAuditEvent).where(eq(financeAuditEvent.workspaceId, me)).orderBy(desc(financeAuditEvent.id)).limit(1);
  return event;
};
const undo = async () => service.restoreDeleted(me, (await lastEvent()).id);

/** Deletes something and brings it back: every row is as it was. */
async function roundTrip(remove: () => Promise<unknown>) {
  const before = await books();
  await remove();
  const gone = await books();
  expect(gone).not.toEqual(before);
  expect(await undo()).toEqual({ left: [] });
  expect(await books()).toEqual(before);
  // Nothing in the log is without a name.
  expect(await db.select().from(financeAuditEvent).where(and(eq(financeAuditEvent.workspaceId, me), eq(financeAuditEvent.action, "outside")))).toEqual([]);
}

const flow = (input: Partial<FlowInput>) =>
  service.recordFlow(me, flowSchema.parse({ type: "expense", amount: "10", currency: "EUR", date: "2025-03-10", description: "Shop", categoryId: id.Groceries, accountId: id.Cash, settled: true, ...input }));
const named = async () => Object.fromEntries((await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, me))).map((a) => [a.name, a.id]));

beforeEach(async () => {
  vi.setSystemTime("2025-06-20T12:00:00Z");
  me = await newWorkspace();
  await service.createAccount(me, accountSchema.parse({ name: "Bank", kind: "bank", currency: "USD", openingBalance: "100", openingDate: "2025-03-01" }));
  await service.createAccount(me, accountSchema.parse({ name: "Savings", kind: "savings", currency: "EUR" }));
  await service.createAccount(me, accountSchema.parse({ name: "Pets", kind: "expense", icon: "🐾" }));
  id = await named();
  id.Trip = await service.saveTag(me, tagSchema.parse({ name: "Trip", color: "blue" }));
  [{ id: file }] = await db.insert(financeFile).values({ workspaceId: me, bucket: "finance", key: `${me}/r`, name: "receipt.pdf", contentType: "application/pdf", size: 9 }).returning();
});

describe("restoring", () => {
  it("brings back a split expense with its tag and receipt", async () => {
    const entry = await flow({ amount: "30", categoryId: "", splits: [{ categoryId: id.Groceries, amount: "10" }, { categoryId: id.Transport, amount: "20" }], tagIds: [id.Trip], fileIds: [file], notes: "Late" });
    await roundTrip(() => service.deleteEntry(me, entry));
  });

  it("brings back a transfer between currencies", async () => {
    const entry = await service.recordTransfer(me, transferSchema.parse({ fromAccountId: id.Cash, toAccountId: id.Bank, amount: "10", toAmount: "11.37", date: "2025-04-01", description: "Move" }));
    await roundTrip(() => service.deleteEntry(me, entry));
  });

  it("brings back a bill with its payments, and one payment by itself", async () => {
    const bill = await flow({ amount: "50", settled: false, counterparty: "Power", dueDate: "2025-04-01" });
    const [document] = await queries.listDocuments(me, "payable", "2025-06-20");
    const paid = await service.settleDocument(me, settleSchema.parse({ documentId: document.id, accountId: id.Cash, amount: "30", date: "2025-03-20" }));
    await roundTrip(() => service.deleteEntry(me, bill));
    await roundTrip(() => service.deleteEntry(me, paid));

    // Paid again in the meantime: there is no room for the first payment any more.
    await service.deleteEntry(me, paid);
    const { id: event } = await lastEvent();
    await service.settleDocument(me, settleSchema.parse({ documentId: document.id, accountId: id.Cash, amount: "50", date: "2025-03-21" }));
    const before = await books();
    await expect(service.restoreDeleted(me, event)).rejects.toThrow("paid again since");
    expect(await books()).toEqual(before);
  });

  it("brings back a payment with the card's fee on it, and the fee by itself", async () => {
    const card = await service.createAccount(me, accountSchema.parse({ name: "Card", kind: "prepaid", currency: "EUR", details: { cardFee: "0.9" } }));
    const bill = await flow({ amount: "50", settled: false, counterparty: "Power", tagIds: [id.Trip] });
    const [document] = await queries.listDocuments(me, "payable", "2025-06-20");
    const paid = await service.settleDocument(me, settleSchema.parse({ documentId: document.id, accountId: card, amount: "50", date: "2025-03-20", cardFee: true }));
    const [fee] = await db.select().from(financeEntry).where(eq(financeEntry.feeOfId, paid));
    // Money back on the fee keeps pointing at it.
    await flow({ type: "refund", amount: "0.10", date: "2025-03-25", categoryId: id["Fees & charges"], refundOfId: fee.id });
    for (const gone of [paid, bill, fee.id]) await roundTrip(() => service.deleteEntry(me, gone));
  });

  it("brings back an expense its refund pointed at, and a refund only while it fits", async () => {
    const bought = await flow({ amount: "40" });
    const refund = await flow({ type: "refund", amount: "25", date: "2025-03-20", refundOfId: bought });
    await roundTrip(() => service.deleteEntry(me, bought));
    await roundTrip(() => service.deleteEntry(me, refund));
    await service.deleteEntry(me, refund);
    const { id: event } = await lastEvent();
    await flow({ type: "refund", amount: "30", date: "2025-03-21", refundOfId: bought });
    await expect(service.restoreDeleted(me, event)).rejects.toThrow("refunded again since");
  });

  it("brings back everything deleted together, also what was part of the opening balance", async () => {
    // Before the bank's stated balance, so the opening balance moves along with it.
    const first = await flow({ currency: "USD", accountId: id.Bank, date: "2025-02-01", amount: "15", inOpening: true });
    const second = await flow({ currency: "USD", accountId: id.Bank, date: "2025-02-10", amount: "7", inOpening: true });
    const third = await flow({ tagIds: [id.Trip] });
    await roundTrip(() => service.bulkDelete(me, bulkDeleteSchema.parse({ ids: [first, second, third] })));
    const balance = (await queries.listAccounts(me)).find((a) => a.id === id.Bank)!.balances.get("USD");
    expect(balance).toBe(1_000_000n);
  });

  it("brings back an opening balance, unless there is another", async () => {
    const [opening] = await db.select().from(financeEntry).where(and(eq(financeEntry.workspaceId, me), eq(financeEntry.kind, "opening")));
    await roundTrip(() => service.deleteEntry(me, opening.id));
    // Together with something that moved it first.
    const covered = await flow({ currency: "USD", accountId: id.Bank, date: "2025-02-01", amount: "15", inOpening: true });
    await roundTrip(() => service.bulkDelete(me, bulkDeleteSchema.parse({ ids: [covered, opening.id] })));
  });

  it("brings back a split recurring item, once all its categories are there", async () => {
    const splits = [{ categoryId: id.Housing, amount: "495" }, { categoryId: id["Fees & charges"], amount: "5" }];
    const recurring = await service.saveRecurring(me, recurringSchema.parse({ type: "expense", name: "Rent", splits, accountId: id.Cash, amount: "500", currency: "EUR", frequency: "monthly", nextDate: "2025-05-31" }));
    await roundTrip(() => service.deleteRecurring(me, recurring));
    await service.deleteRecurring(me, recurring);
    const { id: event } = await lastEvent();
    await service.deleteAccount(me, id["Fees & charges"]);
    await expect(service.restoreDeleted(me, event)).rejects.toThrow("Fees & charges");
  });

  it("counts a restored occurrence as recorded", async () => {
    const recurring = await service.saveRecurring(me, recurringSchema.parse({ type: "expense", name: "Rent", categoryId: id.Housing, accountId: id.Cash, amount: "500", currency: "EUR", frequency: "monthly", nextDate: "2025-05-31" }));
    const record = (occurrence: string) => service.recordOccurrence(me, occurrenceSchema.parse({ recurringId: recurring, occurrence, date: occurrence, amount: "500", currency: "EUR", categoryId: id.Housing, accountId: id.Cash, settled: true }));
    const entry = await record("2025-05-31");
    await roundTrip(() => service.deleteEntry(me, entry));
    await roundTrip(() => service.deleteRecurring(me, recurring));

    await service.deleteEntry(me, entry);
    const { id: event } = await lastEvent();
    await record("2025-05-31");
    await expect(service.restoreDeleted(me, event)).rejects.toThrow("recorded again since");
  });

  it("brings back an account or category with what went with it", async () => {
    await service.saveGoal(me, goalSchema.parse({ name: "Car", targetAmount: "1000", currency: "EUR", accountId: id.Savings }));
    await service.savePayee(me, payeeDetailsSchema.parse({ name: "Vet", categoryId: id.Pets, accountId: id.Savings }));
    await service.saveRule(me, ruleSchema.parse({ match: "vet", type: "expense", categoryId: id.Pets, amountOver: "5" }));
    await service.setBudget(me, budgetSchema.parse({ categoryId: id.Pets, month: "2025-06-01", amount: "80" }));
    await roundTrip(() => service.deleteAccount(me, id.Savings));
    await roundTrip(() => service.deleteAccount(me, id.Pets));

    await service.deleteAccount(me, id.Pets);
    const { id: event } = await lastEvent();
    const again = await service.createAccount(me, accountSchema.parse({ name: "pets", kind: "expense" }));
    await expect(service.restoreDeleted(me, event)).rejects.toThrow("something else called “Pets”");
    await service.deleteAccount(me, again);
    await service.restoreDeleted(me, event);
    expect((await named()).Pets).toBe(id.Pets);
  });

  it("brings back tags, payees, rules, goals, rates and reconciliations", async () => {
    await flow({ tagIds: [id.Trip] });
    await service.saveRule(me, ruleSchema.parse({ match: "shop", type: "expense", categoryId: id.Groceries, tagId: id.Trip }));
    await service.saveGoal(me, goalSchema.parse({ name: "Car", targetAmount: "1000", currency: "EUR", savedAmount: "12.50" }));
    await service.savePayee(me, payeeDetailsSchema.parse({ name: "Vet", notes: "Ask for Kim", accountNumber: "NL00 1234", bank: "Bank A", aliases: "Animal clinic\nDierenarts" }));
    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.9123456789", date: "2025-06-01" }));
    await service.saveReconciliation(me, reconcileSchema.parse({ accountId: id.Cash, date: "2025-03-31", balance: "-10" }));
    const [rule] = await db.select().from(financeRule).where(eq(financeRule.workspaceId, me));
    const [goal] = await db.select().from(financeGoal).where(eq(financeGoal.workspaceId, me));
    const { rows: [rate] } = await db.execute<{ id: string }>(sql`select id from finance_rate where workspace_id = ${me}`);
    const { rows: [check] } = await db.execute<{ id: string }>(sql`select id from finance_reconciliation where workspace_id = ${me}`);
    for (const remove of [
      () => service.deleteTag(me, id.Trip),
      () => service.deletePayee(me, { name: "Vet" }),
      () => service.deleteRule(me, rule.id),
      () => service.deleteGoal(me, goal.id),
      () => service.deleteRate(me, rate.id),
      () => service.deleteReconciliation(me, check.id),
    ]) await roundTrip(remove);
    expect((await db.select().from(financePayee).where(eq(financePayee.workspaceId, me)))[0].accountNumber).toBe("NL00 1234");
  });

  it("brings back a payee from when its website had no field of its own", async () => {
    await service.savePayee(me, payeeDetailsSchema.parse({ name: "Vet", contact: "vet.example" }));
    await service.deletePayee(me, { name: "Vet" });
    await undo();
    expect(await queries.getPayee(me, "Vet")).toMatchObject({ contact: null, website: "vet.example", aliases: [] });
  });

  it("brings back a file taken off, until it is gone for good", async () => {
    const entry = await flow({ fileIds: [file] });
    await roundTrip(() => service.removeAttachment(me, entry, file));
    await service.removeAttachment(me, entry, file);
    const taken = (await lastEvent()).id;
    await service.deleteEntry(me, entry);
    const deleted = (await lastEvent()).id;
    await expect(service.restoreDeleted(me, taken)).rejects.toThrow("The transaction it was on is deleted too");
    await service.restoreDeleted(me, deleted);
    await purgeDeletedFiles(new Date("2025-07-25T00:00:00Z"));
    await expect(service.restoreDeleted(me, taken)).rejects.toThrow("files are kept for 30 days");
  });

  it("says what could not come back with it", async () => {
    const entry = await flow({ tagIds: [id.Trip], fileIds: [file] });
    await service.deleteEntry(me, entry);
    const { id: event } = await lastEvent();
    await service.deleteTag(me, id.Trip);
    await purgeDeletedFiles(new Date("2025-07-25T00:00:00Z"));
    expect(await service.restoreDeleted(me, event)).toEqual({ left: ["a tag, which is deleted", "a file, which was kept for 30 days"] });
  });

  it("asks for what it depends on first", async () => {
    const entry = await flow({ categoryId: id.Pets });
    await service.deleteEntry(me, entry);
    const { id: event } = await lastEvent();
    await service.deleteAccount(me, id.Pets);
    const { id: category } = await lastEvent();
    await expect(service.restoreDeleted(me, event)).rejects.toThrow("“Pets” it was on is deleted too");
    await service.restoreDeleted(me, category);
    await service.restoreDeleted(me, event);
    expect(await db.select().from(financeEntry).where(eq(financeEntry.id, entry))).toHaveLength(1);
  });

  it("doesn't bring back amounts in another base currency", async () => {
    await service.saveRule(me, ruleSchema.parse({ match: "vet", type: "expense", categoryId: id.Groceries, amountOver: "5" }));
    await service.setBudget(me, budgetSchema.parse({ categoryId: id.Pets, month: "2025-06-01", amount: "80" }));
    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.9", date: "2025-06-01" }));
    const [rule] = await db.select().from(financeRule).where(eq(financeRule.workspaceId, me));
    await service.deleteRule(me, rule.id);
    const deletedRule = (await lastEvent()).id;
    await service.deleteAccount(me, id.Pets);
    const deletedCategory = (await lastEvent()).id;
    await updateBaseCurrency(me, { baseCurrency: "USD" });
    await expect(service.restoreDeleted(me, deletedRule)).rejects.toThrow("earlier base currency");
    expect((await service.restoreDeleted(me, deletedCategory)).left).toEqual(["its budgets, which were in your earlier base currency"]);
  });

  it("restores once, only your own, and only what was deleted", async () => {
    const entry = await flow({});
    const added = (await lastEvent()).id;
    await expect(service.restoreDeleted(me, added)).rejects.toThrow("nothing to restore");
    await service.deleteEntry(me, entry);
    const { id: event } = await lastEvent();
    const other = await newWorkspace();
    await expect(service.restoreDeleted(other, event)).rejects.toThrow("nothing to restore");
    await service.restoreDeleted(me, event);
    await expect(service.restoreDeleted(me, event)).rejects.toThrow("already restored");
    // Deleting it again is a new event, which can be restored again.
    await roundTrip(() => service.deleteEntry(me, entry));
  });
});
