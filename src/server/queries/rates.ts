import "server-only";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db";
import { financeAccount, financeEntry, financePosting, financeRate, financeWatchedCurrency } from "@/db/schema/ledger";
import { accountKinds } from "@/lib/accounts";
import { type IsoDate, today } from "@/lib/dates";
import { convert, toUnits } from "@/lib/money";
import { type DatedRate, rateOn } from "@/lib/rates";
import { getSettings } from "@/server/service/settings";

import type { Amounts } from "./amounts";
import { accountLabel } from "./account-label";

export type Rates = Map<string, DatedRate>;

/** Every rate into the base currency, per currency, oldest first. */
export const rateHistory = cache(async (workspaceId: string, baseCurrency: string) => {
  const rows = await db
    .select({
      currency: financeRate.currency,
      rate: financeRate.rate,
      date: financeRate.date,
      source: financeRate.source,
      buyRate: financeRate.buyRate,
      endDate: financeRate.endDate,
    })
    .from(financeRate)
    .where(and(eq(financeRate.workspaceId, workspaceId), eq(financeRate.baseCurrency, baseCurrency)))
    .orderBy(asc(financeRate.date), asc(financeRate.source));
  const history = new Map<string, DatedRate[]>();
  for (const { currency, ...rate } of rows) history.set(currency, [...(history.get(currency) ?? []), rate]);
  return history;
});

/** The rate in force on `day`, per currency. */
export async function ratesOn(workspaceId: string, baseCurrency: string, day: IsoDate): Promise<Rates> {
  const history = await rateHistory(workspaceId, baseCurrency);
  return new Map([...history].map(([currency, rates]) => [currency, rateOn(rates, day)!]));
}

/** Today's rate per currency into the base currency: what balances and plans are worth now. */
export async function latestRates(workspaceId: string, baseCurrency: string): Promise<Rates> {
  const settings = await getSettings(workspaceId);
  return ratesOn(workspaceId, baseCurrency, settings ? today(settings.timeZone) : "9999-12-31");
}

/**
 * For money that moved: each amount at the rate of its own day, so a past month keeps the figure
 * it had. Amounts in a currency without any rate stay in it, to be reported as missing.
 */
export async function datedConverter(workspaceId: string) {
  const settings = await getSettings(workspaceId);
  const base = settings?.baseCurrency ?? "";
  const history = settings ? await rateHistory(workspaceId, base) : new Map<string, DatedRate[]>();
  return (units: bigint, currency: string, date: IsoDate): [currency: string, units: bigint] => {
    const rate = currency === base ? undefined : rateOn(history.get(currency) ?? [], date);
    return rate ? [base, convert(units, rate.rate, base)] : [currency, units];
  };
}

/** Your own rates for one currency, newest first. */
export async function listOwnRates(workspaceId: string, baseCurrency: string, currency: string) {
  return db
    .select()
    .from(financeRate)
    .where(
      and(
        eq(financeRate.workspaceId, workspaceId),
        eq(financeRate.baseCurrency, baseCurrency),
        eq(financeRate.currency, currency),
        eq(financeRate.source, "manual"),
      ),
    )
    .orderBy(desc(financeRate.date));
}

export async function watchedCurrencies(workspaceId: string) {
  const rows = await db.select().from(financeWatchedCurrency).where(eq(financeWatchedCurrency.workspaceId, workspaceId));
  return new Set(rows.map((row) => row.currency));
}

/** One amount in the base currency, or undefined when its currency has no rate. */
export function unitsInBase(units: bigint, currency: string, baseCurrency: string, rates: Rates) {
  if (currency === baseCurrency) return units;
  const rate = rates.get(currency);
  return rate ? convert(units, rate.rate, baseCurrency) : undefined;
}

/** Sum of amounts in the base currency. Currencies without a rate are listed in `missing`. */
export function toBase(amounts: Amounts, baseCurrency: string, rates: Rates) {
  let total = 0n;
  const missing: string[] = [];
  for (const [currency, units] of amounts) {
    if (currency === baseCurrency) total += units;
    else if (rates.has(currency)) total += unitsInBase(units, currency, baseCurrency, rates)!;
    else if (units !== 0n) missing.push(currency);
  }
  return { total, missing };
}

/** Currencies in use, base first, for currency pickers. */
export async function usedCurrencies(workspaceId: string, baseCurrency: string) {
  const rows = await db
    .selectDistinct({ currency: financeAccount.currency })
    .from(financeAccount)
    .where(and(eq(financeAccount.workspaceId, workspaceId), sql`${financeAccount.currency} is not null`));
  const others = rows.map((r) => r.currency!).filter((c) => c !== baseCurrency).sort();
  return [baseCurrency, ...others];
}

/** Transfers that changed one currency into another, newest first. */
export async function listExchanges(workspaceId: string, limit = 50) {
  const moneyKinds = (Object.keys(accountKinds) as (keyof typeof accountKinds)[]).filter((kind) => accountKinds[kind].group === "money");
  const rows = await db
    .select({
      id: financeEntry.id,
      date: financeEntry.date,
      account: accountLabel(),
      currency: financePosting.currency,
      amount: financePosting.amount,
    })
    .from(financePosting)
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .where(and(eq(financePosting.workspaceId, workspaceId), eq(financeEntry.kind, "transfer"), inArray(financeAccount.kind, moneyKinds)))
    .orderBy(desc(financeEntry.date), desc(financeEntry.createdAt));

  const entries = new Map<string, typeof rows>();
  for (const row of rows) entries.set(row.id, [...(entries.get(row.id) ?? []), row]);
  return [...entries.values()]
    .flatMap((lines) => {
      const out = lines.find((line) => toUnits(line.amount) < 0n);
      const into = lines.find((line) => toUnits(line.amount) > 0n);
      if (!out || !into || out.currency === into.currency) return [];
      return [
        {
          id: out.id,
          date: out.date,
          from: { units: -toUnits(out.amount), currency: out.currency, account: out.account },
          to: { units: toUnits(into.amount), currency: into.currency, account: into.account },
        },
      ];
    })
    .slice(0, limit);
}

/** Several accounts' balances in the base currency, each converted on its own, as each is listed. */
export function sumInBase(balances: Amounts[], baseCurrency: string, rates: Rates) {
  const each = balances.map((amounts) => toBase(amounts, baseCurrency, rates));
  return { total: each.reduce((sum, one) => sum + one.total, 0n), missing: [...new Set(each.flatMap((one) => one.missing))] };
}
