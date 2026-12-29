import "server-only";

import { and, eq, gt, isNull, or } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db";
import { financeNoticeState } from "@/db/schema/ledger";
import { accountKinds, categoryIcon } from "@/lib/accounts";
import { addDays, daysBetween, monthRange, monthStart, today as todayIn } from "@/lib/dates";
import { forecast } from "@/lib/forecast";
import type { Format } from "@/lib/format";
import { dueLabel } from "@/lib/labels";
import { parseAmount, roundMoney } from "@/lib/money";
import { transactionsHref } from "@/lib/entry-filters";
import type { NoticeGroup, NoticeKind } from "@/lib/notices";
import { rateSummary } from "@/lib/rate-view";
import { frequencies, scheduleLabel, upcomingHref } from "@/lib/recurring";
import { cashOutlook } from "@/server/cash";
import { biggestPurchases, doubleEntries, lastReconciled, lastRecorded, priceChanges } from "@/server/insights";
import { accountPace, budgetMonth, latestRates, listAccounts, listGoals, rateHistory, toBase, unitsInBase, upcoming, type Amounts } from "@/server/queries";
import { addTo } from "@/server/queries/amounts";
import { foreignCurrencies } from "@/server/rate-sync";
import { getNoticeSettings } from "@/server/service/notices";
import { getSettings } from "@/server/service/settings";
import { workspacesOf } from "@/server/workspaces";

/** A balance not checked against a statement for this long is worth a look. */
const CHECK_AFTER_DAYS = 35;
/** A card is near its limit from this share of it, in percent. */
const NEAR_LIMIT = 80n;
/** Days without anything new before the records are called behind. */
const STALE_DAYS = 7;
/** A budget is nearly spent from this share of it, in percent, */
const NEARLY_SPENT = 80n;
/** and worth saying while this many days are left to do something about it. */
const DAYS_TO_ACT = 5;
/** Running short is warned about at least this far ahead. */
const SHORT_DAYS = 14;

/** One thing to tell someone, ready to show: plain values only, so it can cross to the client. */
export type Notice = {
  /** Names this occurrence, so hiding it doesn't hide the next one. */
  key: string;
  kind: NoticeKind;
  group: NoticeGroup;
  title: string;
  detail: string;
  href: string;
  badge?: "Bill" | "Invoice";
  icon?: string;
  amount?: string;
  income?: boolean;
  /** "Overdue", "Dec 29"… */
  when?: string;
  late?: boolean;
};

/** What there is to tell about the books of a workspace, going by what `viewerId` wants to hear about. */
async function build(workspaceId: string, viewerId: string, format: Format): Promise<Notice[]> {
  const [settings, wants, workspaces] = await Promise.all([getSettings(workspaceId), getNoticeSettings(viewerId), workspacesOf(viewerId)]);
  if (!settings) return [];
  const off = new Set<string>(wants.noticeOff);
  const today = todayIn(settings.timeZone);
  const base = settings.baseCurrency;
  const month = today.slice(0, 7);
  const [rates, all] = await Promise.all([latestRates(workspaceId, base), listAccounts(workspaceId)]);
  const accounts = all.filter((a) => accountKinds[a.kind].group === "money");
  const until = addDays(today, wants.noticeDays);
  const [due, outlook, budget, checked, history, inUse] = await Promise.all([
    upcoming(workspaceId, today, until),
    cashOutlook({ workspaceId, accounts, base, today, until: addDays(today, Math.max(SHORT_DAYS, wants.noticeDays)), rates }),
    budgetMonth(workspaceId, monthStart(today), base, rates),
    lastReconciled(workspaceId),
    rateHistory(workspaceId, base),
    foreignCurrencies(workspaceId, base),
  ]);
  const notices: Notice[] = [];

  if (!off.has("due")) {
    const coming: typeof due = [];
    for (const item of due) {
      if (item.date === null || item.dueIn === null || item.dueIn > wants.noticeDays) continue;
      const income = item.type === "income";
      if (income && !wants.noticeIncome) continue;
      // What isn't due yet is summed up below; the list of it is on the Upcoming page.
      if (item.dueIn > 0) {
        coming.push(item);
        continue;
      }
      const series = item.recurring;
      const bill = item.document;
      notices.push({
        key: `due:${item.key}:now`,
        kind: "due",
        group: "now",
        title: item.name,
        detail: series ? `${scheduleLabel(series.row, format)} · ${item.detail}` : item.detail,
        href: upcomingHref(item),
        badge: bill ? (bill.kind === "payable" ? "Bill" : "Invoice") : undefined,
        amount: format.money(item.amount, item.currency, { sign: income ? "always" : "auto" }),
        income,
        when: dueLabel(item.dueIn),
        late: item.dueIn < 0,
      });
    }
    if (coming.length > 0) {
      const sum = (type: "income" | "expense") => {
        const amounts: Amounts = new Map();
        const list = coming.filter((item) => item.type === type);
        for (const item of list) addTo(amounts, item.currency, item.amount);
        // In their own currencies: a new exchange rate is no reason to bring a dismissed one back.
        const key = [...amounts].map(([currency, units]) => `${currency}${units}`).sort().join("+");
        return { count: list.length, key, ...toBase(amounts, base, rates) };
      };
      const out = sum("expense");
      const into = sum("income");
      const missing = [...new Set([...out.missing, ...into.missing])];
      const last = coming.reduce((latest, item) => (item.date! > latest ? item.date! : latest), today);
      const covered =
        out.total === 0n || out.missing.length > 0 || outlook.missing.size > 0
          ? undefined
          : outlook.cash >= out.total
            ? `You have ${format.money(outlook.cash, base)} in cash and bank`
            : `More than the ${format.money(outlook.cash, base)} you have in cash and bank`;
      const main = out.count ? out : into;
      notices.push({
        key: `soon:${last}:${coming.length}:${out.key}:${into.key}`,
        kind: "due",
        group: "soon",
        title: out.count ? `${out.count} payment${out.count === 1 ? "" : "s"} by ${format.nearDate(last)}` : `Money coming in by ${format.nearDate(last)}`,
        detail: [
          covered,
          out.count > 0 && into.total > 0n && `${format.money(into.total, base)} expected in`,
          missing.length > 0 && `Not counting ${missing.join(", ")}: no exchange rate yet`,
        ]
          .filter(Boolean)
          .join(" · "),
        href: "/upcoming",
        icon: "🗓️",
        amount: main.total === 0n ? undefined : format.money(main.total, base, { sign: out.count ? "auto" : "always" }),
        income: out.count === 0,
      });
    }
  }

  if (!off.has("low")) {
    const { list, events, cash } = outlook;
    const days = daysBetween(today, addDays(today, Math.max(SHORT_DAYS, wants.noticeDays)));
    // The level to stay above, in the base currency; zero unless one is set on the account.
    const floors = new Map(
      list.map((a) => [a.id, unitsInBase(parseAmount(a.details?.lowBalance ?? "") ?? 0n, a.currency ?? base, base, rates) ?? 0n]),
    );
    // Measured from that level, so the forecast's "below zero" means below it.
    const balances = new Map(list.map((a) => [a.id, toBase(a.balances, base, rates).total - floors.get(a.id)!]));
    for (const short of forecast({ today, length: days, start: cash, events, accounts: balances }).shortfalls) {
      const account = list.find((a) => a.id === short.accountId)!;
      const floor = floors.get(account.id)!;
      const level = floor === 0n ? "zero" : format.money(floor, base);
      notices.push({
        key: `low:${account.id}:${month}`,
        kind: "low",
        group: "now",
        title: short.date === today ? `${account.name} is below ${level}` : `${account.name} drops below ${level}`,
        detail: balances.get(account.id)! < 0n ? "Its balance right now" : "Going by what is due from it",
        href: `/accounts/${account.id}`,
        icon: "⚠️",
        amount: format.money(short.units + floor, base),
        when: short.date === today ? "Today" : format.nearDate(short.date),
        late: true,
      });
    }
  }

  if (!off.has("limit")) {
    for (const card of accounts) {
      const limit = card.kind === "card" ? (parseAmount(card.details?.creditLimit ?? "") ?? 0n) : 0n;
      if (limit <= 0n) continue;
      const currency = card.currency ?? base;
      // A card's balance is shown as what is owed on it.
      const owed = card.balances.get(currency) ?? 0n;
      if (owed * 100n < limit * NEAR_LIMIT) continue;
      const over = owed >= limit;
      notices.push({
        key: `limit:${card.id}:${over ? "over" : "near"}:${month}`,
        kind: "limit",
        group: over ? "now" : "watch",
        title: over ? `${card.name} has reached its limit` : `${card.name} is near its limit`,
        detail: `${format.money(owed, currency)} of ${format.money(limit, currency)} used`,
        href: `/accounts/${card.id}`,
        icon: "💳",
      });
    }
  }

  if (!off.has("price")) {
    for (const change of await priceChanges(workspaceId, today)) {
      // Once the recurring item expects the new amount, there is nothing left to do.
      if (change.currency === change.expectedCurrency && change.expected === change.amount) continue;
      const difference = change.amount - change.usual;
      const up = difference > 0n;
      const size = up ? difference : -difference;
      notices.push({
        key: `price:${change.entryId}`,
        kind: "price",
        group: "watch",
        title: `${change.name} went ${up ? "up" : "down"} ${format.money(size, change.currency)}`,
        detail: `${format.money(change.amount, change.currency)}, was ${format.money(change.usual, change.currency)} · about ${format.money(size * BigInt(frequencies[change.frequency].perYear), change.currency)} a year`,
        href: `/recurring/${change.recurringId}`,
        icon: up ? "📈" : "📉",
      });
    }
  }

  if (!off.has("budget")) {
    const daysLeft = daysBetween(today, monthRange(today).end);
    const biggest = await biggestPurchases(workspaceId, today, base, rates);
    for (const line of budget.lines) {
      if (line.type !== "expense" || line.budget === null || line.budget <= 0n) continue;
      const top = biggest.get(line.categoryId);
      const over = line.actual > line.budget;
      // Early enough to act: most of it gone with time to go. One large payment, such as rent, is not a pace.
      const early =
        !over &&
        line.actual * 100n >= line.budget * NEARLY_SPENT &&
        line.actual < line.budget &&
        daysLeft >= DAYS_TO_ACT &&
        (top?.units ?? 0n) * 100n < line.actual * NEARLY_SPENT;
      if (!over && !early) continue;
      const left = daysLeft === 0 ? "last day of the month" : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;
      notices.push({
        key: `budget:${line.categoryId}:${month}:${over ? "over" : "near"}`,
        kind: "budget",
        group: "watch",
        title: over
          ? `${line.name} is ${format.money(line.actual - line.budget, base)} over budget`
          : `${line.name} is ${(line.actual * 100n) / line.budget}% spent with ${daysLeft} days to go`,
        detail: over
          ? [`${format.money(line.budget, base)} planned`, left, top && `biggest: ${top.name} ${format.money(top.amount, top.currency)} on ${format.nearDate(top.date)}`]
              .filter(Boolean)
              .join(" · ")
          : `${format.money(line.budget - line.actual, base)} left, about ${format.money(roundMoney((line.budget - line.actual) / BigInt(daysLeft), base), base)} a day`,
        href: `/categories/${line.categoryId}`,
        icon: categoryIcon(line.icon, "expense"),
      });
    }
  }

  if (!off.has("goal")) {
    for (const goal of await listGoals(workspaceId, today)) {
      if (goal.reached || !goal.targetDate) continue;
      let pace: string | undefined;
      if (goal.targetDate < today) {
        pace = `Was due ${format.nearDate(goal.targetDate)}`;
      } else if (goal.accountId) {
        const { months, pace: saving } = await accountPace(workspaceId, { accountId: goal.accountId, left: goal.left }, today);
        // Too young an account says nothing yet.
        if (months === 0 || (saving?.reach && saving.reach <= goal.targetDate)) continue;
        pace = saving ? `you are adding about ${format.money(saving.perMonth, goal.currency)}` : "nothing is being added";
      } else {
        // Without an account to follow: behind a straight line from when it was made to its date.
        const start = todayIn(settings.timeZone, goal.createdAt);
        const elapsed = daysBetween(start, today);
        const whole = daysBetween(start, goal.targetDate);
        if (elapsed < 30 || whole <= 0 || goal.saved * BigInt(whole) * 10n >= goal.target * BigInt(elapsed) * 9n) continue;
      }
      const needed = goal.targetDate < today ? undefined : `Save ${format.money(goal.perMonth!, goal.currency)} a month to reach it by ${format.date(goal.targetDate)}`;
      notices.push({
        key: `goal:${goal.id}:${month}`,
        kind: "goal",
        group: "watch",
        title: `${goal.name} is behind`,
        detail: [needed, pace].filter(Boolean).join(" · ") || `${format.money(goal.left, goal.currency)} still to save`,
        href: `/goals/${goal.id}`,
        icon: "🎯",
      });
    }
  }

  if (!off.has("double")) {
    for (const twice of await doubleEntries(workspaceId, today)) {
      notices.push({
        key: `double:${twice.ids.join(",")}`,
        kind: "double",
        group: "watch",
        title: `${twice.payee} may be recorded twice`,
        detail: `${twice.ids.length} of ${format.money(twice.units, twice.currency)} on ${format.nearDate(twice.date)}`,
        href: transactionsHref({ payee: twice.payee, from: twice.date, to: twice.date }),
        icon: "👯",
      });
    }
  }

  // Old records only matter when something above is worked out from them.
  if (!off.has("stale") && notices.some((n) => n.kind === "low" || n.kind === "budget")) {
    const last = await lastRecorded(workspaceId);
    const days = last ? daysBetween(todayIn(settings.timeZone, last), today) : 0;
    if (days >= STALE_DAYS) {
      notices.push({
        key: `stale:${last!.toISOString()}`,
        kind: "stale",
        group: "watch",
        title: `Nothing recorded for ${days} days`,
        detail: "The balance and budget warnings may be behind",
        href: "/transactions",
        icon: "📝",
      });
    }
  }

  if (!off.has("rate")) {
    // Only a rate a total is using: money held in that currency, or something due in it.
    const counted = new Set([
      ...all.flatMap((a) => [...a.balances].filter(([, units]) => units !== 0n).map(([currency]) => currency)),
      ...due.map((item) => item.currency),
    ]);
    for (const currency of inUse) {
      const summary = rateSummary(history.get(currency) ?? [], today);
      if (!counted.has(currency) || !(summary?.stale ?? true)) continue;
      notices.push({
        key: `rate:${currency}:${month}`,
        kind: "rate",
        group: "watch",
        title: `${currency} rate is out of date`,
        detail: summary ? `Your totals use the rate of ${format.nearDate(summary.date)}` : "Your totals leave this currency out",
        href: `/exchange-rates/${currency}`,
        icon: "💱",
      });
    }
  }

  // Checking a balance saves the result, so it is not for someone who can only view.
  const viewer = workspaces.find(({ id }) => id === workspaceId)?.role === "viewer";
  if (!off.has("check") && !viewer) {
    const unchecked = accounts.filter((a) => {
      if (!["bank", "card", "savings", "prepaid"].includes(a.kind) || a.balances.size === 0) return false;
      // A balance entered with the account came from the bank, so it counts as a check.
      const last = checked.get(a.id) ?? a.balanceDate ?? todayIn(settings.timeZone, a.createdAt);
      return daysBetween(last, today) > CHECK_AFTER_DAYS;
    });
    for (const account of unchecked) {
      const currency = account.currency ?? base;
      const units = account.balances.get(currency) ?? 0n;
      const last = checked.get(account.id);
      notices.push({
        key: `check:${account.id}:${month}`,
        kind: "check",
        group: "watch",
        title:
          account.kind === "card"
            ? `Do you still owe ${format.money(units, currency)} on ${account.name}?`
            : `Does ${account.name} still hold ${format.money(units, currency)}?`,
        detail: last ? `Last checked against a statement on ${format.nearDate(last)}` : "Never checked against a statement",
        href: `/accounts/${account.id}/reconcile`,
        icon: "✓",
      });
    }
  }
  return notices;
}

/**
 * Everything to tell `viewerId` about the books of a workspace: the Notifications page,
 * the sidebar count and the dashboard all read this, so they agree. Which kinds and how far ahead
 * is the viewer's own choice, as is how dates and amounts are written; what they snoozed or dismissed is in `hidden`.
 */
export const loadNotices = cache(async (workspaceId: string, viewerId: string, day: string, format: Format) => {
  const [notices, states] = await Promise.all([
    build(workspaceId, viewerId, format),
    db
      .select({ key: financeNoticeState.key, until: financeNoticeState.until })
      .from(financeNoticeState)
      .where(and(eq(financeNoticeState.workspaceId, workspaceId), eq(financeNoticeState.userId, viewerId), or(isNull(financeNoticeState.until), gt(financeNoticeState.until, day)))),
  ]);
  const hiddenUntil = new Map(states.map((state) => [state.key, state.until]));
  return {
    shown: notices.filter((n) => !hiddenUntil.has(n.key)),
    hidden: notices.filter((n) => hiddenUntil.has(n.key)).map((n) => ({ ...n, until: hiddenUntil.get(n.key)! })),
  };
});
