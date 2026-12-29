/**
 * The books at their edges: the largest amounts, currencies without cents or without a rate, month
 * ends and leap days, more refunded than spent, bills paid in parts, and books with nothing in them.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));
vi.mock("@/server/s3", () => ({ bucket: "finance", storageEnabled: true, putObject: async () => {}, deleteObject: async () => {} }));

import { eq } from "drizzle-orm";

import { financeAccount } from "@/db/schema";
import { addDays } from "@/lib/dates";
import { toUnits } from "@/lib/money";
import { movementPeriod } from "@/lib/ranges";
import { accountSchema, budgetSchema, flowSchema, goalSchema, rateSchema, recurringSchema, settleSchema, transferSchema } from "@/lib/schemas";
import { upcomingUntil } from "@/lib/upcoming";
import { activity, payeeSummaries } from "@/server/activity";
import { everydayRate, everydaySpending } from "@/server/insights";
import * as queries from "@/server/queries";
import * as service from "@/server/service";
import { db } from "@/test/db";
import { newWorkspace } from "@/test/people";

let me: string;
let accounts: Record<string, string>;
const DAY = "2025-06-20";

async function start(baseCurrency: string) {
  me = await newWorkspace({ baseCurrency, timeZone: "America/Paramaribo" });
  const rows = await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, me));
  accounts = Object.fromEntries(rows.map((row) => [row.name, row.id]));
}

async function open(name: string, kind: z.input<typeof accountSchema>["kind"], currency: string, more: Partial<z.input<typeof accountSchema>> = {}) {
  accounts[name] = await service.createAccount(me, accountSchema.parse({ name, kind, currency, ...more }));
}

const flow = (input: Partial<z.input<typeof flowSchema>>) =>
  service.recordFlow(
    me,
    flowSchema.parse({ type: "expense", amount: "10", currency: "EUR", date: "2025-06-10", description: "Test", categoryId: accounts.Groceries, settled: true, accountId: accounts.Bank, ...input }),
  );
const list = () => queries.listAccounts(me);
const worth = async (base: string) => queries.worthInBase(await list(), base, await queries.ratesOn(me, base, DAY));
const units = toUnits;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${DAY}T15:00:00Z`) });
  await start("EUR");
  await open("Bank", "bank", "EUR");
});

describe("large amounts", () => {
  it("keeps every cent of the largest amounts, and refuses more", async () => {
    await flow({ type: "income", amount: "999999999999999.99", categoryId: accounts.Salary });
    await flow({ type: "income", amount: "999999999999999.99", categoryId: accounts.Salary });
    await flow({ amount: "0.01" });
    expect((await worth("EUR")).total).toBe(units("1999999999999999.97"));
    const { income } = await queries.flows(me, "2025-06-01", "2025-06-30");
    expect(income.get("EUR")).toBe(units("1999999999999999.98"));
    const refused = flowSchema.safeParse({ type: "expense", amount: "1000000000000000", currency: "EUR", date: DAY, description: "x", settled: true });
    expect(refused.error?.issues[0].message).toBe("That amount is too large");
  });
});

describe("currencies", () => {
  it("keeps weak currencies exact when the rate was typed the other way round", async () => {
    await open("Jakarta", "bank", "IDR", { openingBalance: "1000000000", openingDate: "2025-06-01" });
    await service.setRate(me, rateSchema.parse({ currency: "IDR", rate: "16350", date: "2025-01-01", perBase: true }));
    // 1,000,000,000 / 16,350
    expect((await worth("EUR")).total).toBe(units("61162.08"));
  });

  it("has whole yen and three decimals of a dinar", async () => {
    await start("JPY");
    await open("Bank", "bank", "JPY");
    await open("Kuwait", "bank", "KWD", { openingBalance: "1.234", openingDate: "2025-06-01" });
    await service.setRate(me, rateSchema.parse({ currency: "KWD", rate: "480.55", date: "2025-01-01" }));
    expect((await worth("JPY")).total).toBe(units("593"));
    expect(flowSchema.safeParse({ type: "expense", amount: "10.5", currency: "JPY", date: DAY, description: "x", settled: true }).success).toBe(false);
  });

  it("says what it leaves out without a rate, and never counts it as zero or one", async () => {
    await open("Dakar", "bank", "XOF", { openingBalance: "50000", openingDate: "2025-06-01" });
    await flow({ type: "income", amount: "100", categoryId: accounts.Salary });
    expect(await worth("EUR")).toEqual({ total: units("100"), missing: ["XOF"] });
  });

  it("charges a foreign purchase what the account paid, in the category's own currency", async () => {
    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.9", date: "2025-01-01" }));
    await flow({ amount: "10", currency: "USD", accountAmount: "9.35" });
    expect((await worth("EUR")).total).toBe(units("-9.35"));
  });
});

describe("dates", () => {
  it("puts the last and first moments of a month in their own month", async () => {
    for (const date of ["2024-02-29", "2024-03-01", "2024-12-31", "2025-01-01"]) await flow({ date });
    const months = await queries.monthlyFlows(me, "2024-02-01", "2025-01-31");
    expect(months.filter((m) => m.expenses.size > 0).map((m) => m.month)).toEqual(["2024-02-01", "2024-03-01", "2024-12-01", "2025-01-01"]);
    expect((await queries.flows(me, "2024-02-29", "2024-02-29")).expenses.get("EUR")).toBe(units("10"));
  });

  it("keeps a bill on the 31st on the last day of short months", async () => {
    await service.saveRecurring(
      me,
      recurringSchema.parse({ type: "expense", name: "Rent", amount: "100", currency: "EUR", categoryId: accounts.Groceries, accountId: accounts.Bank, frequency: "monthly", nextDate: "2025-08-31" }),
    );
    const items = await queries.upcoming(me, DAY, "2026-04-30");
    expect(items.map((item) => item.date)).toEqual(["2025-08-31", "2025-09-30", "2025-10-31", "2025-11-30", "2025-12-31", "2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });

  it("refuses a year that is a slip", () => {
    for (const date of ["0202-06-01", "1899-12-31", "2200-01-01", "2025-02-29"]) {
      expect(flowSchema.safeParse({ type: "expense", amount: "1", currency: "EUR", date, description: "x", settled: true, categoryId: "c", accountId: "a" }).success).toBe(false);
    }
  });
});

describe("refunds and bills", () => {
  it("lets a category go below zero when more came back than was spent", async () => {
    await flow({ amount: "30" });
    await flow({ type: "refund", amount: "50" });
    const rates = await queries.ratesOn(me, "EUR", DAY);
    const result = await queries.breakdownInBase(me, { from: "2025-06-01", to: "2025-06-30", type: "expense", by: "category" }, "EUR", rates);
    expect(result.total).toBe(units("-20"));
    expect((await worth("EUR")).total).toBe(units("20"));
  });

  it("counts a bill once when it is made, and what is left of it until it is paid", async () => {
    await flow({ amount: "100", settled: false, accountId: "", counterparty: "Plumber", dueDate: "2025-06-15" });
    const [bill] = await queries.listDocuments(me, "payable", DAY);
    for (const amount of ["33.33", "33.33"]) await service.settleDocument(me, settleSchema.parse({ documentId: bill.id, amount, date: "2025-06-18", accountId: accounts.Bank }));
    const [left] = await queries.listDocuments(me, "payable", DAY);
    expect(left.outstanding).toBe(units("33.34"));
    expect(left.dueIn).toBe(-5);
    expect((await queries.flows(me, "2025-06-01", "2025-06-30")).expenses.get("EUR")).toBe(units("100"));
    expect((await worth("EUR")).total).toBe(units("-100"));
    await expect(service.settleDocument(me, settleSchema.parse({ documentId: bill.id, amount: "33.35", date: "2025-06-18", accountId: accounts.Bank }))).rejects.toThrow();
  });
});

describe("everyday spending", () => {
  it("is over 90 days, today included, less what came back", async () => {
    await flow({ date: "2025-03-23", amount: "90" }); // The first of the 90 days.
    await flow({ date: "2025-03-22", amount: "500" }); // A day too early.
    await flow({ date: DAY, amount: "180" });
    await flow({ type: "refund", date: "2025-06-01", amount: "90" });
    const { totals, days } = await everydaySpending(me, DAY, []);
    expect(totals).toEqual(new Map([["EUR", units("180")]]));
    expect(everydayRate(totals.get("EUR")!, days, "EUR")).toBe(units("2"));
  });

  it("counts the days before the first purchase, once the books are that old", async () => {
    // Paid to a recurring name, so not counted itself.
    await flow({ date: "2025-01-10", amount: "500", counterparty: "Landlord" });
    await flow({ date: "2025-06-10", amount: "90" });
    expect((await everydaySpending(me, DAY, ["Landlord"])).days).toBe(90);
  });

  it("averages new books over at least a month, however early the starting balance", async () => {
    await open("Savings", "savings", "EUR", { openingBalance: "100", openingDate: "2024-01-01" });
    await flow({ date: "2025-06-10", amount: "90" });
    expect((await everydaySpending(me, DAY, [])).days).toBe(30);
  });

  it("is averaged once it is all in one currency", () => {
    // 218.43 of the base plus USD 19.99 at 37.5 over 30 days. Averaging the dollars first gives 32.41.
    expect(everydayRate(units("218.43") + units("749.63"), 30, "SRD")).toBe(units("32.27"));
    // More came back than was spent.
    expect(everydayRate(units("-5"), 30, "SRD")).toBe(0n);
  });
});

describe("one account over time", () => {
  it("starts on its own first day and stays exact, however large", async () => {
    await open("Late", "savings", "EUR", { openingBalance: "900000000000000.01", openingDate: "2025-06-01" });
    await flow({ date: "2025-01-10", amount: "5" });
    await flow({ date: "2025-06-10", accountId: accounts.Late, amount: "0.02" });
    expect(await queries.firstEntryDate(me, accounts.Late)).toBe("2025-06-01");
    expect(await queries.firstEntryDate(me, accounts.Groceries)).toBe("2025-01-10");
    const late = (await list()).filter((a) => a.id === accounts.Late);
    const trend = (await queries.accountTrends(me, ["2025-05-31", "2025-06-01", "2025-06-09", "2025-06-10"], late)).get(accounts.Late);
    expect(trend).toEqual([0n, units("900000000000000.01"), units("900000000000000.01"), units("899999999999999.99")]);
  });
});

describe("money in and out of one account", () => {
  const between = (name: string, after: string, until = DAY) => queries.accountMovements(me, accounts[name], { after, until });

  it("counts from the day after the first, without the starting balance", async () => {
    await open("Savings", "savings", "EUR", { openingBalance: "100", openingDate: "2025-01-01" });
    await flow({ date: "2025-06-01", amount: "1" });
    await flow({ date: "2025-06-02", amount: "2" });
    await flow({ date: "2025-06-03", amount: "4" });
    await flow({ date: "2025-06-05", type: "income", amount: "16", categoryId: accounts.Salary });
    const transfer = { fromAccountId: accounts.Bank, toAccountId: accounts.Savings, amount: "32", date: "2025-06-06", description: "To savings" };
    await service.recordTransfer(me, transferSchema.parse(transfer));
    expect(await between("Bank", "2025-06-01")).toEqual({ opening: 0n, in: units("16"), out: units("38") });
    // Up to a day, that day included.
    expect((await between("Bank", "2025-06-01", "2025-06-03")).out).toBe(units("6"));
    expect(await between("Savings", "2024-12-31")).toEqual({ opening: units("100"), in: units("32"), out: 0n });
  });

  it("adds up to the balance from the first day on, with what was moved that day", async () => {
    await open("Dollars", "bank", "EUR", { openingBalance: "95.79", openingDate: "2025-06-19" });
    await open("Prepaid", "prepaid", "EUR", { openingBalance: "0.08", openingDate: "2025-06-19" });
    await service.recordTransfer(me, transferSchema.parse({ fromAccountId: accounts.Dollars, toAccountId: accounts.Prepaid, amount: "95", date: "2025-06-19", description: "Top up" }));
    await flow({ date: "2025-06-20", accountId: accounts.Prepaid, amount: "10.08" });
    const now = await list();
    for (const [name, moved] of [["Dollars", ["95.79", "0", "95"]], ["Prepaid", ["0.08", "95", "10.08"]]] as const) {
      const first = (await queries.firstEntryDate(me, accounts[name]))!;
      const { from, whole } = movementPeriod(first, first);
      const got = await between(name, addDays(from, -1));
      expect([whole, got.opening, got.in, got.out]).toEqual([true, ...moved.map(units)]);
      expect(got.opening + got.in - got.out).toBe(now.find((a) => a.id === accounts[name])!.balances.get("EUR"));
    }
  });

  it("reads a charge as added to a debt, and a payment as taken off it", async () => {
    await open("Visa", "card", "EUR", { openingBalance: "50", openingDate: "2025-06-01" });
    await flow({ date: "2025-06-10", accountId: accounts.Visa, amount: "20" });
    await service.recordTransfer(me, transferSchema.parse({ fromAccountId: accounts.Bank, toAccountId: accounts.Visa, amount: "45", date: "2025-06-12", description: "Card" }));
    const visa = await between("Visa", "2025-06-01");
    expect([visa.in, visa.out]).toEqual([units("45"), units("20")]);
    const [card] = (await list()).filter((a) => a.id === accounts.Visa);
    expect(card.balances.get("EUR")).toBe(units("25"));
  });

  it("is nobody else's", async () => {
    await flow({ amount: "5" });
    expect(await queries.accountMovements(crypto.randomUUID(), accounts.Bank, { after: "2025-01-01", until: DAY })).toEqual({ opening: 0n, in: 0n, out: 0n });
  });
});

describe("accounts put away", () => {
  it("still count while there is money on them", async () => {
    await open("Old", "savings", "EUR", { openingBalance: "250", openingDate: "2025-01-01" });
    await open("Empty", "savings", "EUR");
    await service.setAccountArchived(me, accounts.Old, true);
    await service.setAccountArchived(me, accounts.Empty, true);
    expect((await worth("EUR")).total).toBe(units("250"));
    const names = (await list()).map((a) => a.name);
    expect(names).toContain("Old");
    expect(names).not.toContain("Empty");
    const [last] = await queries.netWorthHistory(me, [DAY]);
    expect(last.get("EUR")).toBe(units("250"));
  });
});

describe("totals of a filtered list", () => {
  it("count only the part of a split that is on the category", async () => {
    const other = Object.entries(accounts).find(([name]) => name === "Dining out" || name === "Eating out" || name === "Transport")![1];
    await flow({ amount: "100", categoryId: "", splits: [{ categoryId: accounts.Groceries, amount: "60" }, { categoryId: other, amount: "40" }] });
    await flow({ amount: "5" });
    const filters = { accountId: accounts.Groceries };
    const stats = await queries.entryStats(me, filters, "EUR", new Map());
    expect(JSON.stringify(stats, (_, v) => (typeof v === "bigint" ? String(v) : v instanceof Map ? [...v] : v))).not.toContain("1050000");
    const { entries } = await queries.listEntries(me, filters, { day: DAY });
    expect(entries.map((e) => e.part?.total ?? e.total).sort()).toEqual([units("5"), units("60")].sort());
    // By bank account it is the whole purchase.
    expect((await queries.listEntries(me, { accountId: accounts.Bank }, { day: DAY })).entries.every((e) => !e.part)).toBe(true);
  });
});

describe("what is coming up", () => {
  it("adds up a year of it: overdue, part paid, undated, and in another currency", async () => {
    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.9", date: "2025-01-01" }));
    await flow({ amount: "100", settled: false, accountId: "", counterparty: "Plumber", dueDate: "2025-06-15" });
    const [bill] = await queries.listDocuments(me, "payable", DAY);
    await service.settleDocument(me, settleSchema.parse({ documentId: bill.id, amount: "33.33", date: "2025-06-18", accountId: accounts.Bank }));
    await flow({ amount: "20", settled: false, accountId: "", counterparty: "Neighbour" });
    await flow({ type: "income", amount: "50", categoryId: accounts.Salary, settled: false, accountId: "", counterparty: "Client", dueDate: "2025-07-01" });
    const recurring = { type: "expense", categoryId: accounts.Groceries, accountId: accounts.Bank } as const;
    await service.saveRecurring(me, recurringSchema.parse({ ...recurring, name: "Streaming", amount: "9.99", currency: "USD", frequency: "monthly", nextDate: "2025-07-01" }));
    await service.saveRecurring(me, recurringSchema.parse({ ...recurring, name: "Insurance", amount: "695", currency: "EUR", frequency: "yearly", nextDate: DAY }));

    const rates = await queries.latestRates(me, "EUR");
    const items = await queries.upcoming(me, DAY, upcomingUntil("12m", DAY));
    const { toPay, toReceive, overdue, missing } = queries.summarizeUpcoming(items, "EUR", rates);
    // 66.67 left of the overdue bill + 20 undated + 12 times 9.99 USD at 0.9, each to the cent + 695 once.
    expect(toPay).toEqual({ total: units("889.55"), dated: 14, undated: 1, missing: [] });
    expect(toReceive).toEqual({ total: units("50"), dated: 1, undated: 0, missing: [] });
    expect({ overdue, missing }).toEqual({ overdue: 1, missing: [] });
  });
});

describe("nothing yet", () => {
  it("gives zeros, not errors", async () => {
    const rates = await queries.latestRates(me, "EUR");
    expect(await worth("EUR")).toEqual({ total: 0n, missing: [] });
    expect((await queries.flows(me, "2025-06-01", "2025-06-30")).income.size).toBe(0);
    const breakdown = await queries.breakdownInBase(me, { from: "2025-06-01", to: "2025-06-30", type: "expense", by: "category" }, "EUR", rates);
    expect(breakdown).toMatchObject({ total: 0n, items: [], missing: [] });
    expect(await queries.upcoming(me, DAY, "2025-12-31")).toEqual([]);
    const { lines } = await activity(me, { everything: true }, "EUR");
    expect(lines).toEqual([]);
    expect(payeeSummaries(lines, DAY).size).toBe(0);
    expect((await everydaySpending(me, DAY, [])).totals).toEqual(new Map());
    const { lines: plan } = await queries.budgetMonth(me, "2025-06-01", "EUR", rates);
    expect(plan.every((line) => line.actual === 0n && line.budget === null)).toBe(true);
  });
});

describe("goals, budgets and statements", () => {
  it("never saves less than nothing towards a goal, nor asks for more than is left", async () => {
    await flow({ amount: "40" });
    await service.saveGoal(me, goalSchema.parse({ name: "Trip", targetAmount: "100", currency: "EUR", accountId: accounts.Bank, targetDate: "2025-09-30" }));
    const [goal] = await queries.listGoals(me, DAY);
    expect(goal.reached).toBe(false);
    expect(goal.perMonth! * BigInt(goal.monthsLeft!)).toBeGreaterThanOrEqual(goal.left);
  });

  it("goes by what an account grew, not by what it started with", async () => {
    const save = (amount: string, date: string) => flow({ type: "income", amount, date, categoryId: accounts.Salary, accountId: accounts.Pot });
    const pace = () => queries.accountPace(me, { accountId: accounts.Pot, left: units("600") }, DAY);
    await open("Pot", "savings", "EUR", { openingBalance: "1000", openingDate: "2025-04-05" });
    // Two full months by Jun 20: from Apr 20 on, so what came before that is left out.
    await save("50", "2025-04-20");
    await save("300", "2025-05-01");
    await save("100", "2025-06-20");
    expect(await pace()).toEqual({ months: 2, pace: { perMonth: units("200"), reach: "2025-09-20" } });
    await flow({ amount: "400", date: "2025-06-19", accountId: accounts.Pot });
    expect(await pace()).toEqual({ months: 2, pace: null });
    await open("New", "savings", "EUR", { openingBalance: "10", openingDate: "2025-06-01" });
    expect(await queries.accountPace(me, { accountId: accounts.New, left: 1n }, DAY)).toEqual({ months: 0, pace: null });
  });

  it("treats a budget of zero as none", async () => {
    await service.setBudget(me, budgetSchema.parse({ categoryId: accounts.Groceries, month: "2025-06-01", amount: "0" }));
    const { lines } = await queries.budgetMonth(me, "2025-06-01", "EUR", new Map());
    expect(lines.find((l) => l.categoryId === accounts.Groceries)?.budget).toBeNull();
  });

  it("moves money between currencies without making or losing any", async () => {
    await open("Dollars", "bank", "USD");
    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.9", date: "2025-01-01" }));
    await flow({ type: "income", amount: "100", categoryId: accounts.Salary });
    await service.recordTransfer(me, transferSchema.parse({ fromAccountId: accounts.Bank, toAccountId: accounts.Dollars, amount: "90", toAmount: "100", date: "2025-06-11", description: "Dollars" }));
    expect((await worth("EUR")).total).toBe(units("100"));
    const { income, expenses } = await queries.flows(me, "2025-06-01", "2025-06-30");
    expect([income.get("EUR"), expenses.size]).toEqual([units("100"), 0]);
  });
});
