import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));

import { financeAccount, financeEntry, financeGoal, financeRecurring } from "@/db/schema";
import { addDays, today } from "@/lib/dates";
import { standardFormat } from "@/lib/format";
import { defaultNoticeSettings } from "@/lib/notices";
import { accountSchema, budgetSchema, flowSchema, goalSchema, noticeSchema, occurrenceSchema, rateSchema, reconcileSchema, recurringSchema } from "@/lib/schemas";
import { loadNotices } from "@/server/notifications";
import * as service from "@/server/service";
import { db } from "@/test/db";
import { newPerson, newWorkspace } from "@/test/people";

const day = today("UTC");
let person: Awaited<ReturnType<typeof newPerson>>;
let me: string;
let bank: string;
let groceries: string;

beforeEach(async () => {
  person = await newPerson();
  me = await newWorkspace({}, person.id);
  bank = await service.createAccount(me, accountSchema.parse({ name: "Bank", kind: "bank", currency: "EUR" }));
  groceries = (await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, me))).find((a) => a.name === "Groceries")!.id;
  await addedDaysAgo(bank, 40);
});

/** A new account isn't asked about until its balance is a while old. */
const addedDaysAgo = (id: string, days: number) => db.update(financeAccount).set({ createdAt: new Date(Date.now() - days * 864e5) }).where(eq(financeAccount.id, id));

const spend = (input: { amount: string; date?: string; settled?: boolean }) =>
  service.recordFlow(
    me,
    flowSchema.parse({
      type: "expense",
      currency: "EUR",
      date: day,
      description: "Test",
      counterparty: "Water company",
      categoryId: groceries,
      accountId: input.settled === false ? "" : bank,
      settled: true,
      ...input,
    }),
  );

const load = async () => loadNotices(me, person.id, day, standardFormat);
const kinds = async () => (await load()).shown.map((n) => `${n.group}:${n.kind}`).sort();

describe("notifications", () => {
  it("lists what needs action and what to watch", async () => {
    await service.setBudget(me, budgetSchema.parse({ categoryId: groceries, month: day, amount: "5" }));
    await spend({ amount: "10" });
    // An overdrawn account, a category over budget and a balance never checked.
    expect(await kinds()).toEqual(["now:low", "watch:budget", "watch:check"]);
  });

  it("leaves out the kinds switched off", async () => {
    await spend({ amount: "10" });
    await service.updateNoticeSettings(person.id, noticeSchema.parse({ noticeDays: 7, noticeIncome: true, noticeOff: ["low", "check"] }));
    expect(await kinds()).toEqual([]);
  });

  it("goes by the choices of whoever is looking, not of whose books they are", async () => {
    const { id: guest } = await newPerson("Guest");
    await spend({ amount: "10" });
    const seen = async (viewer: string) => (await loadNotices(me, viewer, day, standardFormat)).shown.map((n) => n.kind).sort();
    expect([await seen(person.id), await seen(guest)]).toEqual([["check", "low"], ["check", "low"]]);

    await service.updateNoticeSettings(guest, noticeSchema.parse({ noticeDays: 30, noticeIncome: false, noticeOff: ["low"] }));
    expect([await seen(person.id), await seen(guest)]).toEqual([["check", "low"], ["check"]]);
    expect(await service.getNoticeSettings(person.id)).toEqual(defaultNoticeSettings);
    // Saving again replaces the choice.
    await service.updateNoticeSettings(guest, noticeSchema.parse({ noticeDays: 3, noticeIncome: true, noticeOff: [] }));
    expect(await service.getNoticeSettings(guest)).toMatchObject({ noticeDays: 3, noticeIncome: true, noticeOff: [] });
    expect(await seen(guest)).toEqual(["check", "low"]);

    // How far ahead is their own as well: the bill due in 20 days is only there for who looks a month ahead.
    await service.updateNoticeSettings(guest, noticeSchema.parse({ noticeDays: 30, noticeIncome: true, noticeOff: ["low", "check"] }));
    await service.recordFlow(me, flowSchema.parse({ type: "expense", currency: "EUR", date: day, description: "Later", counterparty: "Water company", categoryId: groceries, amount: "5", settled: false, dueDate: addDays(day, 20) }));
    expect(await seen(guest)).toEqual(["due"]);
    expect(await seen(person.id)).toEqual(["check", "low"]);
  });

  it("hides what one person snoozed or dismissed, until the day it returns", async () => {
    await spend({ amount: "10" });
    const [low, check] = (await load()).shown;
    await service.hideNotice(me, person.id, low.key, addDays(day, 1));
    await service.hideNotice(me, person.id, check.key, null);
    expect((await load()).shown).toEqual([]);
    expect((await load()).hidden.map((n) => n.until)).toEqual([addDays(day, 1), null]);
    // Someone else in the same books still sees both.
    expect((await loadNotices(me, "someone-else", day, standardFormat)).shown).toHaveLength(2);
    // The snooze has run out the next day; the dismissal has not.
    expect((await loadNotices(me, person.id, addDays(day, 1), standardFormat)).shown.map((n) => n.key)).toEqual([low.key]);
    await service.showNotice(me, person.id, check.key);
    expect((await loadNotices(me, person.id, day, standardFormat)).shown.map((n) => n.key)).toEqual([check.key]);
  });
});

describe("warnings", () => {
  const of = async (kind: string) => (await load()).shown.filter((n) => n.kind === kind);
  const open = (input: object) => service.createAccount(me, accountSchema.parse({ kind: "bank", currency: "EUR", ...input }));

  it("warns below the level set on an account", async () => {
    await open({ name: "Spare", openingBalance: "100", details: { lowBalance: "150" } });
    const [notice] = (await of("low")).filter((n) => n.title.startsWith("Spare"));
    expect(notice.title).toMatch(/is below .*150/);
    expect(notice.amount).toMatch(/100/);
    expect(notice.detail).toBe("Its balance right now");
  });

  it("says when an account is only going to run short", async () => {
    const id = await open({ name: "Rent money", openingBalance: "100" });
    await service.saveRecurring(
      me,
      recurringSchema.parse({ name: "Rent", type: "expense", amount: "120", currency: "EUR", categoryId: groceries, accountId: id, frequency: "monthly", nextDate: addDays(day, 5) }),
    );
    const [notice] = (await of("low")).filter((n) => n.title.startsWith("Rent money"));
    expect([notice.title, notice.detail]).toEqual([expect.stringContaining("drops below zero"), "Going by what is due from it"]);
  });

  it("warns about a card from 80% of its limit, and louder at the limit", async () => {
    await open({ name: "Low", kind: "card", openingBalance: "79", details: { creditLimit: "100" } });
    await open({ name: "Near", kind: "card", openingBalance: "80", details: { creditLimit: "100" } });
    await open({ name: "Full", kind: "card", openingBalance: "100", details: { creditLimit: "100" } });
    expect((await of("limit")).map((n) => `${n.group}:${n.title}`).sort()).toEqual(["now:Full has reached its limit", "watch:Near is near its limit"]);
  });

  it("notices a recurring price that changed, but not a bill that always varies", async () => {
    const series = async (name: string, amounts: string[]) => {
      await service.saveRecurring(
        me,
        recurringSchema.parse({ name, type: "expense", amount: amounts[0], currency: "EUR", categoryId: groceries, accountId: bank, frequency: "weekly", nextDate: addDays(day, -7 * amounts.length) }),
      );
      for (const [i, amount] of amounts.entries()) {
        const date = addDays(day, -7 * (amounts.length - i));
        await service.recordOccurrence(
          me,
          occurrenceSchema.parse({ recurringId: await idOf(name), occurrence: date, amount, currency: "EUR", categoryId: groceries, date, accountId: bank, settled: true }),
        );
      }
    };
    const idOf = async (name: string) => (await db.select().from(financeRecurring).where(eq(financeRecurring.workspaceId, me))).find((r) => r.name === name)!.id;
    await series("Fixed", ["10", "10", "12"]);
    await series("Varies", ["10", "11", "12"]);
    expect((await of("price")).map((n) => n.title)).toEqual([expect.stringMatching(/^Fixed went up /)]);
  });

  it("says when nothing has been recorded for a week", async () => {
    await spend({ amount: "1" });
    expect(await of("stale")).toEqual([]);
    await db.update(financeEntry).set({ createdAt: new Date(Date.now() - 8 * 864e5) }).where(eq(financeEntry.workspaceId, me));
    expect((await of("stale")).map((n) => n.title)).toEqual(["Nothing recorded for 8 days"]);
  });
});

describe("what each notification says", () => {
  const of = async (kind: string) => (await load()).shown.filter((n) => n.kind === kind);

  it("asks whether an account still holds what the books say, and links to the check", async () => {
    await spend({ amount: "10" });
    const [check] = await of("check");
    expect(check.title).toMatch(/Does Bank still hold -.*10/);
    expect(check.href).toBe(`/accounts/${bank}/reconcile`);
  });

  it("asks only once a balance is 35 days old: from its last check, else from the day it was entered, else from the day the account was added", async () => {
    const asked = async () => (await of("check")).map((n) => n.title.match(/^Does (\w+)/)![1]).sort();
    const open = (name: string, openingDate?: string) =>
      service.createAccount(me, accountSchema.parse({ name, kind: "bank", currency: "EUR", ...(openingDate && { openingBalance: "100", openingDate }) }));
    await open("Today", day);
    await open("Edge", addDays(day, -35));
    const old = await open("Old", addDays(day, -36));
    // Bank has no balance of its own yet, only a payment.
    await spend({ amount: "10" });
    expect(await asked()).toEqual(["Bank", "Old"]);
    await addedDaysAgo(bank, 35);
    expect(await asked()).toEqual(["Old"]);
    await service.saveReconciliation(me, reconcileSchema.parse({ accountId: old, date: day, balance: "100" }));
    expect(await asked()).toEqual([]);
  });

  it("sums up what is coming instead of listing it", async () => {
    for (const name of ["Rent", "Phone"]) {
      await service.saveRecurring(
        me,
        recurringSchema.parse({ name, type: "expense", amount: "20", currency: "EUR", categoryId: groceries, accountId: bank, frequency: "monthly", nextDate: addDays(day, 2) }),
      );
    }
    const soon = (await load()).shown.filter((n) => n.group === "soon");
    expect(soon).toHaveLength(1);
    expect(soon[0]).toMatchObject({ href: "/upcoming", title: expect.stringContaining("2 payments") });
    expect(soon[0].amount).toMatch(/40/);
  });

  it("says which currency the sum of what is coming leaves out, and stays dismissed when rates change", async () => {
    const series = (name: string, currency: string) =>
      service.saveRecurring(
        me,
        recurringSchema.parse({ name, type: "expense", amount: "20", currency, categoryId: groceries, accountId: "", frequency: "monthly", nextDate: addDays(day, 2) }),
      );
    const soon = async () => (await load()).shown.filter((n) => n.group === "soon");
    await series("Hosting", "USD");
    const [only] = await soon();
    expect(only).toMatchObject({ amount: undefined, detail: "Not counting USD: no exchange rate yet" });
    await series("Phone", "EUR");
    const [both] = await soon();
    expect(both.title).toContain("2 payments");
    expect(both.amount).toMatch(/20/);
    // What is left out could be more than there is.
    expect(both.detail).toBe("Not counting USD: no exchange rate yet");

    await service.hideNotice(me, person.id, both.key, null);
    await service.setRate(me, rateSchema.parse({ currency: "USD", rate: "0.5", date: day }));
    expect(await soon()).toEqual([]);
    const [hidden] = (await load()).hidden;
    expect(hidden.amount).toMatch(/30/);
    expect(hidden.detail).toMatch(/in cash and bank$/);
  });

  it("asks about the same payment recorded twice", async () => {
    await spend({ amount: "7" });
    expect(await of("double")).toEqual([]);
    await spend({ amount: "7" });
    expect((await of("double")).map((n) => n.title)).toEqual(["Water company may be recorded twice"]);
  });

  it("says a goal is behind only when it is", async () => {
    const soon = addDays(day, 90);
    const goal = (name: string, saved: string) => service.saveGoal(me, goalSchema.parse({ name, targetAmount: "1000", currency: "EUR", savedAmount: saved, targetDate: soon }));
    await goal("Trip", "0");
    await goal("Done", "1000");
    // Made a moment ago: too early to say.
    expect(await of("goal")).toEqual([]);
    await db.update(financeGoal).set({ createdAt: new Date(Date.now() - 90 * 864e5) }).where(eq(financeGoal.workspaceId, me));
    expect((await of("goal")).map((n) => n.title)).toEqual(["Trip is behind"]);
  });

  it("forgets a price change once the new amount is expected", async () => {
    await service.saveRecurring(
      me,
      recurringSchema.parse({ name: "Stream", type: "expense", amount: "10", currency: "EUR", categoryId: groceries, accountId: bank, frequency: "weekly", nextDate: addDays(day, -7) }),
    );
    const [item] = await db.select().from(financeRecurring).where(eq(financeRecurring.workspaceId, me));
    await service.recordOccurrence(me, occurrenceSchema.parse({ recurringId: item.id, occurrence: addDays(day, -7), amount: "12", currency: "EUR", categoryId: groceries, date: addDays(day, -7), accountId: bank, settled: true }));
    expect((await of("price")).map((n) => n.title)).toEqual([expect.stringMatching(/^Stream went up .*2/)]);
    await service.setRecurringAmount(me, item.id, "12");
    expect(await of("price")).toEqual([]);
  });
});

describe("a budget nearly spent", () => {
  // Last month, so every date is in the past whatever day the tests run.
  const tenth = `${addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7)}-10`;
  // The rules go by the clock, so the clock is set.
  const budgets = async (on: string) => {
    vi.setSystemTime(new Date(`${on}T12:00:00Z`));
    return (await loadNotices(me, person.id, on, standardFormat)).shown.filter((n) => n.kind === "budget").map((n) => n.title);
  };
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("is warned about with time to act, unless one payment did it or the month is nearly over", async () => {
    await service.setBudget(me, budgetSchema.parse({ categoryId: groceries, month: tenth, amount: "100" }));
    await spend({ amount: "45", date: tenth });
    expect(await budgets(tenth)).toEqual([]);
    await spend({ amount: "40", date: tenth });
    expect(await budgets(tenth)).toEqual([expect.stringMatching(/^Groceries is 85% spent with \d+ days to go$/)]);
    expect(await budgets(`${tenth.slice(0, 7)}-27`)).toEqual([]);
  });

  it("leaves alone one large payment, such as rent", async () => {
    await service.setBudget(me, budgetSchema.parse({ categoryId: groceries, month: tenth, amount: "100" }));
    await spend({ amount: "90", date: tenth });
    expect(await budgets(tenth)).toEqual([]);
  });
});
