/**
 * Every figure against a second set of books. Random but repeatable transactions go through the
 * real service; the test keeps its own simple record of them, with its own rounding and rate
 * lookup, and each query must come to the same amounts. `FIGURES_BOOKS=40` runs more of them.
 */
import { desc, eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { LOG_LEVEL: "silent", NEXT_PUBLIC_APP_URL: "http://localhost:3000" } }));
vi.mock("@/db", () => import("@/test/db"));
vi.mock("@/lib/auth", () => ({ auth: {} }));
vi.mock("@/lib/rate-limit", () => ({ rateLimitResponse: async () => undefined }));
vi.mock("@/server/s3", () => ({ bucket: "finance", storageEnabled: true, putObject: async () => {}, deleteObject: async () => {} }));

import { financeAccount, financeAuditChange, financeAuditEvent, financeEntry, financeRate } from "@/db/schema";
import { standardFormat } from "@/lib/format";
import { toInputValue, toUnits } from "@/lib/money";
import { accountKinds } from "@/lib/accounts";
import { eventSummary, lineText } from "@/lib/audit-describe";
import { accountSchema, bulkCategorySchema, budgetSchema, flowSchema, reconcileSchema, settleSchema, tagSchema, transferSchema, type FlowInput } from "@/lib/schemas";
import { parseQif } from "@/lib/statement";
import { memorySource, zipStream } from "@/lib/zip";
import { activity, payeeSummaries, total } from "@/server/activity";
import { backupFiles, readBackup, restoreBackup } from "@/server/backup";
import { toQif } from "@/server/exports";
import * as queries from "@/server/queries";
import * as service from "@/server/service";
import { db } from "@/test/db";
import { newWorkspace } from "@/test/people";

const TODAY = "2025-06-20";
const DECIMALS: Record<string, number> = { EUR: 2, USD: 2, SRD: 2, JPY: 0, KWD: 3, XOF: 0 };

/* ------------------------------ The second set of books ------------------------------ */

type Line = { category: string; units: bigint };
type Moved = { account: string; currency: string; units: bigint };
type Book = {
  id: string;
  kind: "expense" | "income" | "refund" | "transfer";
  date: string;
  currency: string;
  payee: string;
  tags: string[];
  lines: Line[];
  moved: Moved[];
  /** Left open: what is paid on it so far. */
  open?: { payments: { date: string; units: bigint; moved: Moved }[] };
  refundOf?: string;
  /** The bill whose payment this card fee came on top of. */
  feeOf?: string;
};
type Rate = { currency: string; date: string; rate: string; source: "auto" | "manual"; endDate: string | null };

const abs = (v: bigint) => (v < 0n ? -v : v);
const sum = (list: bigint[]) => list.reduce((a, b) => a + b, 0n);

/** units × rate, to the currency's coin, half away from zero. */
function worth(units: bigint, rate: string, currency: string) {
  const [whole, part = ""] = rate.split(".");
  const coin = 10n ** BigInt(4 - DECIMALS[currency]);
  const den = 10n ** BigInt(part.length) * coin;
  const size = (abs(units) * BigInt(whole + part) * 2n + den) / (den * 2n);
  return (units < 0n ? -size : size) * coin;
}

/** Your own rate from its date until it ends; else the last published one, or the first there is. */
function rateFor(rates: Rate[], currency: string, day: string) {
  const own = rates.filter((r) => r.currency === currency && r.source === "manual" && r.date <= day).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (own && (!own.endDate || day < own.endDate)) return own.rate;
  const published = rates.filter((r) => r.currency === currency && r.source === "auto").sort((a, b) => (a.date < b.date ? -1 : 1));
  return ([...published].reverse().find((r) => r.date <= day) ?? published[0])?.rate;
}

/* ------------------------------ Random, but the same every time ------------------------------ */

function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (from: number, to: number) => from + Math.floor(next() * (to - from + 1));
  const pick = <T,>(list: readonly T[]) => list[int(0, list.length - 1)];
  const chance = (p: number) => next() < p;
  return { int, pick, chance };
}

const day = (offset: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);

async function book(seed: number, base: string) {
  const { int, pick, chance } = random(seed);
  const me = await newWorkspace({ baseCurrency: base, timeZone: "America/Paramaribo" });

  // Every currency but XOF has rates: published ones with gaps, and for USD some of your own.
  const rates: Rate[] = [];
  for (const currency of Object.keys(DECIMALS)) {
    if (currency === base || currency === "XOF") continue;
    for (let d = -400; d <= 0; d += int(1, 40)) {
      const rate = `${int(0, 60)}.${String(int(1, 9_999_999_999)).padStart(10, "0")}`;
      rates.push({ currency, date: day(d), rate, source: "auto", endDate: null });
    }
    if (currency === "USD" || currency === "SRD") {
      rates.push({ currency, date: day(-200), rate: "3.3333333333", source: "manual", endDate: day(-120) });
      rates.push({ currency, date: day(-60), rate: "0.3333333333", source: "manual", endDate: chance(0.5) ? day(-20) : null });
    }
  }
  await db.insert(financeRate).values(rates.map((r) => ({ ...r, workspaceId: me, baseCurrency: base })));

  const currencies = [base, base, "USD", "JPY", "KWD", "SRD", "XOF"];
  const kinds = ["bank", "cash", "savings", "card", "loan", "prepaid", "investment"] as const;
  const money: { id: string; currency: string; owes: boolean; fee: boolean }[] = [];
  for (const [i, currency] of currencies.entries()) {
    const kind = kinds[i];
    const fee = kind === "bank" || kind === "card" || kind === "prepaid";
    const id = await service.createAccount(me, accountSchema.parse({ name: `Money ${i}`, kind, currency, details: fee ? { cardFee: "0.9" } : {} }));
    money.push({ id, currency, owes: kind === "card" || kind === "loan", fee });
  }
  const all = await db.select().from(financeAccount).where(eq(financeAccount.workspaceId, me));
  const expense = all.filter((a) => a.kind === "expense").slice(0, 5).map((a) => a.id);
  const fees = all.find((a) => a.name === "Fees & charges")!.id;
  const income = all.filter((a) => a.kind === "income").slice(0, 3).map((a) => a.id);
  const tags: string[] = [];
  for (const name of ["Trip", "Work"]) tags.push(await service.saveTag(me, tagSchema.parse({ name, color: "blue" })));

  const books = new Map<string, Book>();
  const text = (units: bigint, currency: string) => {
    const digits = (abs(units) / 10n ** BigInt(4 - DECIMALS[currency])).toString().padStart(DECIMALS[currency] + 1, "0");
    return DECIMALS[currency] === 0 ? digits : `${digits.slice(0, -DECIMALS[currency])}.${digits.slice(-DECIMALS[currency])}`;
  };
  const coins = (currency: string, most = 500_000) => BigInt(chance(0.1) ? 1 : int(1, most)) * 10n ** BigInt(4 - DECIMALS[currency]);
  const payees = ["Shop", "Baker", "Employer", ""];

  /** One expense, income or refund as the form sends it, with what it should come to. */
  function flow(kind: "expense" | "income" | "refund", keep?: { date: string; currency: string; open?: boolean; atMost?: bigint }) {
    const currency = keep?.currency ?? pick(currencies);
    const date = keep?.date ?? day(-int(0, 380));
    const pool = [...(kind === "income" ? income : expense)];
    const parts = keep?.atMost === undefined && chance(0.3) ? int(2, 3) : 1;
    const lines: Line[] = Array.from({ length: parts }, () => ({
      category: pool.splice(int(0, pool.length - 1), 1)[0],
      units: keep?.atMost === undefined ? coins(currency) : keep.atMost,
    }));
    const amount = sum(lines.map((l) => l.units));
    const settled = keep?.open === undefined ? kind === "refund" || chance(0.75) : !keep.open;
    const account = pick(money);
    const charged = account.currency === currency ? amount : coins(account.currency);
    const payee = settled ? pick(payees) : pick(payees.slice(0, 3));
    const own = tags.filter(() => chance(0.3));
    const input: FlowInput = {
      type: kind,
      amount: text(amount, currency),
      currency,
      date,
      description: "Something",
      counterparty: payee,
      categoryId: parts === 1 ? lines[0].category : "",
      splits: parts === 1 ? [] : lines.map((l) => ({ categoryId: l.category, amount: text(l.units, currency) })),
      settled,
      accountId: settled ? account.id : "",
      accountAmount: settled && account.currency !== currency ? text(charged, account.currency) : "",
      tagIds: own,
    };
    const out = kind === "expense" ? -1n : 1n;
    const entry: Omit<Book, "id"> = {
      kind,
      date,
      currency,
      payee,
      tags: own,
      lines: lines.map((l) => ({ ...l, units: kind === "refund" ? -l.units : l.units })),
      moved: settled ? [{ account: account.id, currency: account.currency, units: charged * out }] : [],
      ...(settled ? {} : { open: { payments: [] } }),
    };
    return { input: flowSchema.parse(input), entry };
  }

  /** Deletes one, with the card fees on what was paid of it. */
  function forget(id: string) {
    books.delete(id);
    for (const e of books.values()) if (e.refundOf === id) e.refundOf = undefined;
    for (const e of [...books.values()]) if (e.feeOf === id) forget(e.id);
  }

  async function step() {
    const roll = int(1, 100);
    const list = [...books.values()];
    if (roll <= 52) {
      const { input, entry } = flow(chance(0.65) ? "expense" : "income");
      const id = await service.recordFlow(me, input);
      books.set(id, { id, ...entry });
    } else if (roll <= 64) {
      const [from, to] = [pick(money), pick(money)];
      if (from.id === to.id) return;
      const [amount, into] = [coins(from.currency), coins(to.currency)];
      const same = from.currency === to.currency;
      const date = day(-int(0, 380));
      const input = { fromAccountId: from.id, toAccountId: to.id, amount: text(amount, from.currency), toAmount: same ? "" : text(into, to.currency), date, description: "Moved" };
      const id = await service.recordTransfer(me, transferSchema.parse(input));
      const moved = [
        { account: from.id, currency: from.currency, units: -amount },
        { account: to.id, currency: to.currency, units: same ? amount : into },
      ];
      books.set(id, { id, kind: "transfer", date, currency: from.currency, payee: "", tags: [], lines: [], moved });
    } else if (roll <= 76) {
      // Pays part of a bill or invoice, or all that is left.
      const bill = pick(list.filter((e) => e.open && sum(e.open.payments.map((p) => p.units)) < sum(e.lines.map((l) => l.units))));
      if (!bill) return;
      const left = sum(bill.lines.map((l) => l.units)) - sum(bill.open!.payments.map((p) => p.units));
      const coin = 10n ** BigInt(4 - DECIMALS[bill.currency]);
      const part = chance(0.5) ? left : ((left / coin) * BigInt(int(1, 9))) / 10n > 0n ? (((left / coin) * BigInt(int(1, 9))) / 10n || 1n) * coin : left;
      const units = part > left || part === 0n ? left : part;
      const account = pick(money);
      const charged = account.currency === bill.currency ? units : coins(account.currency);
      const date = [bill.date, day(-int(0, 30))].sort()[1];
      const documentId = [...(await queries.listDocuments(me, "payable", TODAY, { status: "all" })), ...(await queries.listDocuments(me, "receivable", TODAY, { status: "all" }))].find((d) => d.entryId === bill.id)!.id;
      const cardFee = bill.kind === "expense" && account.fee && chance(0.5);
      const payment = await service.settleDocument(
        me,
        settleSchema.parse({ documentId, amount: text(units, bill.currency), accountId: account.id, accountAmount: account.currency === bill.currency ? "" : text(charged, account.currency), date, cardFee }),
      );
      const [added] = await db.select().from(financeEntry).where(eq(financeEntry.feeOfId, payment));
      const fee = cardFee ? worth(charged, "0.009", account.currency) : 0n;
      expect(Boolean(added), "a card fee").toBe(fee > 0n);
      if (added) {
        const moved = [{ account: account.id, currency: account.currency, units: -fee }];
        books.set(added.id, { id: added.id, kind: "expense", date, currency: account.currency, payee: "", tags: bill.tags, lines: [{ category: fees, units: fee }], moved, feeOf: bill.id });
      }
      bill.open!.payments.push({ date, units, moved: { account: account.id, currency: account.currency, units: bill.kind === "expense" ? -charged : charged } });
    } else if (roll <= 84) {
      const bought = pick(list.filter((e) => e.kind === "expense" && !list.some((r) => r.refundOf === e.id)));
      if (!bought) return;
      const most = sum(bought.lines.map((l) => l.units));
      const coin = 10n ** BigInt(4 - DECIMALS[bought.currency]);
      const back = chance(0.4) ? most : ((most / coin + 1n) / 2n) * coin;
      const { input, entry } = flow("refund", { date: [bought.date, day(-int(0, 60))].sort()[1], currency: bought.currency, atMost: back });
      const id = await service.recordFlow(me, { ...input, refundOfId: bought.id });
      books.set(id, { id, ...entry, refundOf: bought.id });
    } else if (roll <= 92) {
      // Rewrites one with nothing paid or refunded on it.
      const old = pick(list.filter((e) => (e.kind === "expense" || e.kind === "income") && !e.open?.payments.length && !list.some((r) => r.refundOf === e.id)));
      if (!old) return;
      const { input, entry } = flow(chance(0.8) ? (old.kind as "expense" | "income") : chance(0.5) ? "expense" : "income");
      await service.recordFlow(me, input, old.id);
      books.set(old.id, { id: old.id, ...entry, feeOf: old.feeOf });
    } else if (roll <= 96) {
      const gone = pick(list);
      if (!gone) return;
      await service.deleteEntry(me, gone.id);
      // Half of them come back from the audit log, and then nothing has changed.
      if (chance(0.5)) {
        const [event] = await db.select().from(financeAuditEvent).where(eq(financeAuditEvent.workspaceId, me)).orderBy(desc(financeAuditEvent.id)).limit(1);
        await service.restoreDeleted(me, event.id);
        return;
      }
      forget(gone.id);
    } else {
      // Moves a handful to one category; splits stay, and refunds follow their expense.
      const category = pick(expense);
      const chosen = list.filter(() => chance(0.1));
      if (!chosen.length) return;
      await service.bulkSetCategory(me, bulkCategorySchema.parse({ ids: chosen.map((e) => e.id), categoryId: category }));
      const before = new Map(chosen.filter((e) => e.kind !== "income" && e.lines.length === 1).map((e) => [e.id, e.lines[0].category]));
      for (const id of before.keys()) books.get(id)!.lines[0].category = category;
      for (const e of books.values()) {
        const from = e.refundOf && before.get(e.refundOf);
        if (from) for (const line of e.lines) if (line.category === from) line.category = category;
      }
    }
  }

  return { me, base, rates, money, expense, income, tags, books, step, random: { int, pick, chance } };
}

type Books = Awaited<ReturnType<typeof book>>;

/* ------------------------------ What each figure should be ------------------------------ */

function expected({ base, rates, books, money }: Books) {
  const inBase = (units: bigint, currency: string, on: string) => {
    if (currency === base) return units;
    const rate = rateFor(rates, currency, on);
    return rate === undefined ? undefined : worth(units, rate, base);
  };
  /** Category lines in the base currency, each on its own day; those without a rate left out. */
  const lines = [...books.values()].flatMap((e) =>
    e.lines.flatMap((l) => {
      const units = inBase(l.units, e.currency, e.date);
      return units === undefined ? [] : [{ ...l, units, entry: e, type: e.kind === "income" ? "income" : "expense" }];
    }),
  );
  const balance = (account: string, on: string) =>
    sum([...books.values()].flatMap((e) => [
      ...(e.date <= on ? e.moved : []),
      ...(e.open?.payments ?? []).filter((p) => p.date <= on).map((p) => p.moved),
    ]).filter((m) => m.account === account).map((m) => m.units));
  /** What is still to pay (below zero) or to receive, per currency, at the end of a day. */
  const open = (kind: "expense" | "income", on: string) => {
    const totals = new Map<string, bigint>();
    for (const e of books.values()) {
      if (!e.open || e.kind !== kind || e.date > on) continue;
      const left = sum(e.lines.map((l) => l.units)) - sum(e.open.payments.filter((p) => p.date <= on).map((p) => p.units));
      totals.set(e.currency, (totals.get(e.currency) ?? 0n) + (kind === "expense" ? -left : left));
    }
    return totals;
  };
  const netWorth = (on: string) =>
    sum(money.map((a) => inBase(balance(a.id, on), a.currency, on) ?? 0n)) +
    sum((["expense", "income"] as const).flatMap((kind) => [...open(kind, on)].map(([currency, units]) => inBase(units, currency, on) ?? 0n)));
  return { lines, balance, open, netWorth, inBase };
}

const within = (from: string, to: string) => (l: { entry: Book }) => l.entry.date >= from && l.entry.date <= to;

async function compare(books: Books) {
  const { me, base, money, tags, random } = books;
  const want = expected(books);
  const rates = await queries.latestRates(me, base);
  const inBase = (amounts: queries.Amounts) => queries.toBase(amounts, base, rates).total;

  // Balances: each account, and all of them together, now and on other days.
  const accounts = await queries.listAccounts(me);
  for (const a of money) {
    const shown = accounts.find((x) => x.id === a.id)!.balances.get(a.currency) ?? 0n;
    expect(a.owes ? -shown : shown, `balance of ${a.currency}`).toBe(want.balance(a.id, TODAY));
  }
  expect(queries.worthInBase(accounts, base, rates).total, "net worth").toBe(want.netWorth(TODAY));
  const days = [day(-300), day(-119), day(-60), day(-31), day(-1), TODAY];
  const history = await queries.netWorthHistory(me, days);
  expect(history.map(inBase), "net worth over time").toEqual(days.map(want.netWorth));

  const trends = await queries.accountTrends(me, days, accounts.filter((x) => money.some((a) => a.id === x.id)));
  for (const a of money) {
    expect(trends.get(a.id)!.map((units) => (a.owes ? -units : units)), "an account over time").toEqual(days.map((d) => want.balance(a.id, d)));
    // Money in and out between two days.
    for (const [after, until] of [[days[0], TODAY], [days[2], days[4]]]) {
      const moved = [...books.books.values()].flatMap((e) =>
        [...e.moved.map((m) => ({ ...m, date: e.date })), ...(e.open?.payments ?? []).map((p) => ({ ...p.moved, date: p.date }))]
          .filter((m) => m.account === a.id && m.date > after && m.date <= until)
          .map((m) => m.units),
      );
      const got = await queries.accountMovements(me, a.id, { after, until });
      expect([got.in, got.out], "money in and out").toEqual([sum(moved.filter((units) => units > 0n)), -sum(moved.filter((units) => units < 0n))]);
      expect(got.opening + got.in - got.out, "in less out").toBe(want.balance(a.id, until) - want.balance(a.id, after));
    }
    // Down one account: its last running balance is the balance, and each line moves it by itself.
    const ledger = (await queries.accountLedger(me, a.id))!;
    if (ledger.lines.length) expect(ledger.lines[0].running * (a.owes ? -1n : 1n)).toBe(want.balance(a.id, TODAY));
    ledger.lines.slice(1).forEach((line, i) => expect(ledger.lines[i].running - ledger.lines[i].amount, "running balance").toBe(line.running));
  }

  // Bills and invoices still open.
  for (const [kind, type] of [["payable", "expense"], ["receivable", "income"]] as const) {
    const totals = new Map<string, bigint>();
    for (const d of await queries.listDocuments(me, kind, TODAY)) totals.set(d.currency, (totals.get(d.currency) ?? 0n) + d.outstanding);
    const left = [...want.open(type, TODAY)].filter(([, units]) => units !== 0n).map(([c, units]) => [c, abs(units)] as const);
    expect(new Map([...totals].sort()), kind).toEqual(new Map(left.sort()));
  }

  // Income and spending: per month, day, category and payee.
  const from = day(-random.int(60, 380));
  const to = day(-random.int(0, 59));
  for (const [start, end] of [[from, to], ["2025-06-01", "2025-06-30"], ["2024-01-01", "2025-12-31"]]) {
    const inside = want.lines.filter(within(start, end));
    const of = (type: string) => inside.filter((l) => l.type === type);
    const { income, expenses } = await queries.flows(me, start, end);
    expect([inBase(income), inBase(expenses)], "flows").toEqual([sum(of("income").map((l) => l.units)), sum(of("expense").map((l) => l.units))]);
    for (const m of await queries.monthlyFlows(me, start, end)) {
      const month = inside.filter((l) => l.entry.date.slice(0, 7) === m.month.slice(0, 7));
      expect(inBase(m.expenses), "month").toBe(sum(month.filter((l) => l.type === "expense").map((l) => l.units)));
      expect(inBase(m.income), "month").toBe(sum(month.filter((l) => l.type === "income").map((l) => l.units)));
    }
    for (const type of ["expense", "income"] as const) {
      for (const by of ["category", "payee"] as const) {
        const result = await queries.breakdownInBase(me, { from: start, to: end, type, by }, base, rates);
        const groups = Map.groupBy(of(type), (l) => (by === "category" ? l.category : l.entry.payee));
        expect(new Map(result.items.map((i) => [i.id, [i.units, i.entries]])), by).toEqual(
          new Map([...groups].map(([key, list]) => [key, [sum(list.map((l) => l.units)), new Set(list.map((l) => l.entry.id)).size]])),
        );
        expect(result.total).toBe(sum(of(type).map((l) => l.units)));
        expect(result.entries).toBe(new Set(of(type).map((l) => l.entry.id)).size);
        expect(result.refunded).toBe(-sum(of(type).filter((l) => l.units < 0n).map((l) => l.units)));
      }
    }
    const daily = await queries.dailySpending(me, start, end);
    expect(sum([...daily.values()].map(inBase)), "daily").toBe(sum(of("expense").map((l) => l.units)));
  }

  // The transaction list: its totals, for any filter.
  const category = random.pick(books.expense);
  const filters: { name: string; filter: Parameters<typeof queries.entryTotals>[1]; match: (l: (typeof want.lines)[number]) => boolean }[] = [
    { name: "all", filter: {}, match: () => true },
    { name: "dates", filter: { from, to }, match: within(from, to) },
    { name: "category", filter: { accountId: category }, match: (l) => l.category === category },
    { name: "payee", filter: { payee: "shop" }, match: (l) => l.entry.payee === "Shop" },
    { name: "tag", filter: { tagId: tags[0] }, match: (l) => l.entry.tags.includes(tags[0]) },
    { name: "kind", filter: { kind: "refund" }, match: (l) => l.entry.kind === "refund" },
  ];
  for (const { name, filter, match } of filters) {
    const inside = want.lines.filter(match);
    const totals = await queries.entryTotals(me, filter);
    const spent = sum(inside.filter((l) => l.type === "expense").map((l) => l.units));
    const earned = sum(inside.filter((l) => l.type === "income").map((l) => l.units));
    expect([inBase(totals.income), inBase(totals.spending)], `totals by ${name}`).toEqual([earned, spent]);
    const stats = await queries.entryStats(me, filter, base, rates);
    expect(sum([...stats.days.values()]), `days by ${name}`).toBe(earned - spent);
    const each = [...Map.groupBy(inside.filter((l) => l.type === "expense"), (l) => l.entry.id).values()].map((l) => sum(l.map((x) => x.units))).filter((v) => v > 0n);
    expect(stats.largestExpense, `largest by ${name}`).toBe(each.reduce((a, b) => (b > a ? b : a), 0n));
    expect(stats.averageExpense, `average by ${name}`).toBe(each.length ? sum(each) / BigInt(each.length) : 0n);
  }

  // Category, payee and tag pages.
  expect(total((await activity(me, { categoryId: category }, base)).lines)).toBe(sum(want.lines.filter((l) => l.category === category).map((l) => l.units)));
  expect(total((await activity(me, { tagId: tags[1] }, base)).lines.filter((l) => l.type === "expense"))).toBe(
    sum(want.lines.filter((l) => l.type === "expense" && l.entry.tags.includes(tags[1])).map((l) => l.units)),
  );
  const everything = await activity(me, { everything: true }, base);
  for (const [name, { type, year }] of payeeSummaries(everything.lines, TODAY)) {
    expect(year, `payee ${name}`).toBe(
      sum(want.lines.filter((l) => l.entry.payee.toLowerCase() === name && l.type === type && l.entry.date >= "2025-01-01").map((l) => l.units)),
    );
  }

  // Budgets count what a category spent that month.
  await service.setBudget(me, budgetSchema.parse({ categoryId: category, month: "2025-06-01", amount: "100" }));
  const budget = await queries.budgetMonth(me, "2025-06-01", base, rates);
  const june = want.lines.filter(within("2025-06-01", "2025-06-30"));
  for (const line of budget.lines) expect(line.actual, "budget").toBe(sum(june.filter((l) => l.category === line.categoryId).map((l) => l.units)));
}

const runs = Number(process.env.FIGURES_BOOKS ?? 5);
const steps = Number(process.env.FIGURES_STEPS ?? 90);

/** Every figure of some books by name, so that two sets with other ids can be laid side by side. */
async function figures(workspaceId: string, base: string) {
  const rates = await queries.latestRates(workspaceId, base);
  const range = { from: day(-400), to: day(60) };
  const accounts = await queries.listAccounts(workspaceId, { includeArchived: true });
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const breakdown = async (type: "income" | "expense", by: "category" | "payee") => {
    const { items, total: sum } = await queries.breakdownInBase(workspaceId, { ...range, type, by }, base, rates);
    return [sum, items.map((i) => [i.name, i.units]).sort()];
  };
  const { lines, missing } = await activity(workspaceId, { everything: true }, base);
  return plain({
    accounts: accounts.map((a) => [a.name, a.archivedAt !== null, [...a.balances].sort()]).sort(),
    worth: await queries.netWorthHistory(workspaceId, [day(-300), day(-60), TODAY]),
    months: await queries.monthlyFlows(workspaceId, range.from, range.to),
    breakdowns: [await breakdown("expense", "category"), await breakdown("expense", "payee"), await breakdown("income", "category")],
    stats: await queries.entryStats(workspaceId, {}, base, rates),
    payees: [...payeeSummaries(lines, TODAY)].map(([name, summary]) => [name, summary]).sort(),
    missing: [...missing].sort(),
    open: [...(await queries.listDocuments(workspaceId, "payable", TODAY)), ...(await queries.listDocuments(workspaceId, "receivable", TODAY))]
      .map((d) => [d.description, d.dueDate, d.outstanding, d.status])
      .sort(),
    budgets: (await queries.budgetMonth(workspaceId, `${TODAY.slice(0, 8)}01`, base, rates)).lines.map((l) => [names.get(l.categoryId), l.budget, l.actual]).sort(),
  });
}

const plain = (value: unknown) => JSON.parse(JSON.stringify(value, (_, v) => (typeof v === "bigint" ? String(v) : v instanceof Map ? [...v].sort() : v)));

/** Out as a backup and back in as someone else's books; and out as QIF, which adds up to each balance. */
async function moveAndCompare({ me, base }: Books) {
  const { files } = await backupFiles(me);
  const parts: Uint8Array[] = [];
  for await (const part of zipStream(files())) parts.push(part);
  const { backup, receipts } = await readBackup(memorySource(Buffer.concat(parts)));
  const other = await newWorkspace({ timeZone: "Europe/Amsterdam" });
  await restoreBackup(other, backup, receipts);
  expect(await figures(other, base), "after a restore").toEqual(await figures(me, base));

  const accounts = await queries.listAccounts(me, { includeArchived: true });
  const statements = parseQif(await toQif(me, {}));
  for (const account of accounts.filter((a) => accountKinds[a.kind].group === "money")) {
    const sum = (statements.find((s) => s.name === account.name)?.rows ?? []).reduce((all, row) => all + toUnits(row.amount), 0n);
    const [balance = 0n] = account.balances.values();
    expect(sum, `QIF of ${account.name}`).toBe(account.type === "liability" ? -balance : balance);
  }
}

/** Reconciles every account, to be compared once more has changed. */
async function reconcile({ me, money, books, random }: Books) {
  const on = day(-random.int(0, 200));
  const checks = [];
  for (const { id: account, owes } of money) {
    const onIt = [...books.values()].filter((e) => e.date <= on && e.moved.some((m) => m.account === account));
    const pending = onIt.filter(() => random.chance(0.1)).map((e) => e.id);
    /** What each transaction comes to on the account up to that day, and all payments of bills together. */
    const state = () => ({
      own: new Map([...books.values()].map((e) => [e.id, e.date <= on && !pending.includes(e.id) ? sum(e.moved.filter((m) => m.account === account).map((m) => m.units)) : 0n])),
      payments: sum([...books.values()].flatMap((e) => e.open?.payments ?? []).filter((p) => p.date <= on && p.moved.account === account).map((p) => p.moved.units)),
    });
    const then = state();
    const balance = sum([...then.own.values()]) + then.payments;
    const id = await service.saveReconciliation(me, reconcileSchema.parse({ accountId: account, date: on, balance: toInputValue(owes ? -balance : balance), pendingEntryIds: pending }));
    checks.push({ id, account, then, state });
  }
  return checks;
}

/** Each check that is off is explained to the coin, by the transactions that did it. */
async function compareChecks({ me }: Books, checks: Awaited<ReturnType<typeof reconcile>>) {
  let found = 0;
  for (const { id, account, then, state } of checks) {
    const now = state();
    const { changes, unexplained } = await queries.changesSinceCheck(me, account, id);
    const ids = new Set([...then.own.keys(), ...now.own.keys()]);
    const own = [...ids].map((one) => [one, (now.own.get(one) ?? 0n) - (then.own.get(one) ?? 0n)] as const).filter(([, units]) => units !== 0n);
    // Changes that cancel out leave the check matching: nothing to explain.
    if (sum(own.map(([, units]) => units)) + now.payments - then.payments === 0n) {
      expect(changes, "a check that still matches").toEqual([]);
      continue;
    }
    expect(new Map(changes.filter((one) => ids.has(one.entryId)).map((one) => [one.entryId, one.difference])), "changed since a check").toEqual(new Map(own));
    expect(sum(changes.filter((one) => !ids.has(one.entryId)).map((one) => one.difference)), "payments since a check").toBe(now.payments - then.payments);
    expect(unexplained).toBe(0n);
    const [row] = (await queries.reconciliationHistory(me, account)).filter((one) => one.id === id);
    expect(-row.off).toBe(sum(changes.map((one) => one.difference)));
    found += changes.length;
  }
  return found;
}

/** The log is complete: played back from the start, it ends at the books as they are. And all of it can be read. */
async function replay({ me }: Books) {
  const rows = await db
    .select({ change: financeAuditChange })
    .from(financeAuditChange)
    .innerJoin(financeAuditEvent, eq(financeAuditEvent.id, financeAuditChange.eventId))
    .where(eq(financeAuditEvent.workspaceId, me))
    .orderBy(financeAuditChange.id);
  const state = new Map<string, Map<string, string>>();
  const json = (record: object) => JSON.stringify(Object.entries(record).sort());
  for (const { change } of rows) {
    const table = state.get(change.table) ?? new Map<string, string>();
    state.set(change.table, table);
    // What it changes is what was there.
    expect(table.get(change.rowId), `${change.table} before`).toBe(change.before ? json(change.before) : undefined);
    if (change.after) table.set(change.rowId, json(change.after));
    else table.delete(change.rowId);
  }
  for (const [name, table] of state) {
    const mine = ["finance_entry_tag", "finance_attachment"].includes(name)
      ? sql`entry_id in (select id from finance_entry where workspace_id = ${me})`
      : sql`${sql.identifier(name === "finance_workspace" ? "id" : "workspace_id")} = ${me}`;
    const found = await db.execute<{ row: Record<string, unknown> }>(
      sql`select finance_audit_json(to_jsonb(t)) as row from ${sql.identifier(name)} t where ${mine} ${name === "finance_rate" ? sql`and source <> 'auto'` : sql``}`,
    );
    expect([...table.values()].sort(), name).toEqual(found.rows.map(({ row }) => json(row)).sort());
  }

  let read = 0;
  for await (const events of queries.auditBatches(me, {}, "UTC")) {
    for (const event of events) {
      read += 1;
      const said = eventSummary(event, standardFormat);
      const text = [said.name, said.text, ...event.items.flatMap((item) => [item.name, item.figure, ...item.lines.map(lineText)])].filter(Boolean).join("\n");
      expect(text, event.action).not.toBe("");
      expect(text, event.action).not.toMatch(/undefined|null|NaN|\[object|something deleted since/);
    }
  }
  expect(read).toBe((await queries.listAudit(me, {}, "UTC", standardFormat)).total);
}

describe("every figure against a second set of books", () => {
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));

  it.each(Array.from({ length: runs }, (_, i) => ({ seed: 1000 + i + Number(process.env.FIGURES_SEED ?? 0), base: ["EUR", "JPY", "KWD", "SRD", "USD"][i % 5] })))(
    "agrees for book $seed in $base",
    async ({ seed, base }) => {
      const books = await book(seed, base);
      for (let i = 0; i < steps / 2; i++) await books.step();
      const checks = await reconcile(books);
      expect(await compareChecks(books, checks)).toBe(0);
      for (let i = 0; i < steps / 2; i++) await books.step();
      await compare(books);
      expect(await compareChecks(books, checks)).toBeGreaterThan(0);

      // Archiving is not spending: what is still on an account stays part of what you have.
      const [first] = books.money;
      await service.setAccountArchived(books.me, first.id, true);
      await compare(books);
      await replay(books);
      await moveAndCompare(books);
      expect((await db.select().from(financeEntry).where(eq(financeEntry.workspaceId, books.me))).length).toBeGreaterThan(0);
    },
    60_000,
  );
});
