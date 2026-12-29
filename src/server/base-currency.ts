import "server-only";

import { and, asc, eq, isNotNull, or } from "drizzle-orm";
import type { z } from "zod";

import { db } from "@/db";
import { financeBudget, financeRate, financeRule, financeWorkspace } from "@/db/schema";
import { addDays, today, type IsoDate } from "@/lib/dates";
import { logger } from "@/lib/logger";
import { convert as convertAt, fromUnits, smallestCoin, toUnits } from "@/lib/money";
import { feedRates, feedUrl } from "@/lib/rate-feed";
import { rateOn } from "@/lib/rates";
import type { currencySchema } from "@/lib/schemas";
import { change as logged, derived } from "@/server/audit";
import { latestRates } from "@/server/queries/rates";
import { FinanceError, getSettings } from "@/server/service";

/**
 * Changing the base currency. Transactions and balances keep their own currency, but budgets and rule
 * amounts are kept in the base currency, so those are converted along with it.
 */

type Executor = Pick<typeof db, "select">;

/** What is kept in the base currency. */
async function amountsInBase(executor: Executor, workspaceId: string) {
  const [budgets, rules] = [
    await executor
      .select({ categoryId: financeBudget.categoryId, month: financeBudget.month, amount: financeBudget.amount })
      .from(financeBudget)
      .where(eq(financeBudget.workspaceId, workspaceId)),
    await executor
      .select({ id: financeRule.id, amount: financeRule.amountOver })
      .from(financeRule)
      .where(and(eq(financeRule.workspaceId, workspaceId), isNotNull(financeRule.amountOver))),
  ];
  return { budgets, rules };
}

/** What 1 `to` costs in `from`, or 1 `from` in `to` when `direct`; from the stored rates, else the feed. */
async function rateBetween(workspaceId: string, from: string, to: string, day: IsoDate) {
  const rows = await db
    .select()
    .from(financeRate)
    .where(
      and(
        eq(financeRate.workspaceId, workspaceId),
        or(
          and(eq(financeRate.currency, to), eq(financeRate.baseCurrency, from)),
          and(eq(financeRate.currency, from), eq(financeRate.baseCurrency, to)),
        ),
      ),
    )
    .orderBy(asc(financeRate.date), asc(financeRate.source));
  const known = rateOn(rows.filter((row) => row.currency === to), day);
  if (known) return { rate: known.rate, direct: false };
  try {
    const response = await fetch(feedUrl(to, from, addDays(day, -10), day), { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    const fetched = response.ok ? feedRates(await response.json()).filter((row) => row.currency === to) : [];
    if (fetched.length) return { rate: fetched.at(-1)!.rate, direct: false };
  } catch (error) {
    logger.warn({ err: error }, "could not fetch a rate for the new base currency");
  }
  // From when that was the base currency before: older, but better than none.
  const before = rateOn(rows.filter((row) => row.currency === from), day);
  return before && { rate: before.rate, direct: true };
}

/** An amount at that rate, in whole cents of the new currency and never down to nothing. */
function converted(amount: string, { rate, direct }: { rate: string; direct: boolean }, currency: string) {
  const units = direct ? convertAt(toUnits(amount), rate, currency) : convertAt(toUnits(amount), "1", currency, rate);
  return fromUnits(units > 0n ? units : smallestCoin(currency));
}

async function plan(workspaceId: string, baseCurrency: string) {
  const settings = await getSettings(workspaceId);
  if (!settings) throw new FinanceError("Finance is not set up yet.");
  const from = settings.baseCurrency;
  if (from === baseCurrency) return undefined;
  const { budgets, rules } = await amountsInBase(db, workspaceId);
  const counts = { budgets: budgets.length, rules: rules.length };
  if (budgets.length + rules.length === 0) return { from, counts, between: undefined };
  const between = await rateBetween(workspaceId, from, baseCurrency, today(settings.timeZone));
  if (!between) {
    throw new FinanceError(
      `Your budgets and rule amounts are in ${from} and there is no exchange rate to ${baseCurrency} to convert them with. Set your own rate for ${baseCurrency} on the Exchange rates page first.`,
    );
  }
  return { from, counts, between };
}

/**
 * What changing to `baseCurrency` would convert, and at which rate (1 of the old one in the new).
 * `ownRates` are the currencies valued at a rate of the user's own now: those rates are into the
 * old currency, so totals go by the published ones until they are set again.
 */
export async function previewBaseCurrency(workspaceId: string, input: z.output<typeof currencySchema>) {
  const change = await plan(workspaceId, input.baseCurrency);
  if (!change) return null;
  const { from, counts, between } = change;
  const ownRates = [...(await latestRates(workspaceId, from))].filter(([, rate]) => rate.source === "manual").map(([currency]) => currency);
  if (!between && ownRates.length === 0) return null;
  return { from, ...counts, ownRates, rate: between && (between.direct ? Number(between.rate) : 1 / Number(between.rate)) };
}

export async function updateBaseCurrency(workspaceId: string, { baseCurrency }: z.output<typeof currencySchema>) {
  // The rate is found first: it may have to be fetched, which should not hold a transaction open.
  const change = await plan(workspaceId, baseCurrency);
  if (!change) return;
  await logged("settings.currency", async (tx) => {
    const [settings] = await tx.select().from(financeWorkspace).where(eq(financeWorkspace.id, workspaceId)).for("update");
    // Someone else changed it in the meantime: their change stands, and nothing is converted twice.
    if (settings.baseCurrency !== change.from) throw new FinanceError("The base currency was just changed. Look at it again.");
    await tx.update(financeWorkspace).set({ baseCurrency }).where(eq(financeWorkspace.id, workspaceId));

    const { budgets, rules } = await amountsInBase(tx, workspaceId);
    if (budgets.length + rules.length === 0) return;
    if (!change.between) throw new FinanceError("Your budgets were just changed. Try again.");
    const convert = (amount: string) => converted(amount, change.between!, baseCurrency);
    await derived(tx, async () => {
      for (const { categoryId, month, amount } of budgets) {
        await tx
          .update(financeBudget)
          .set({ amount: convert(amount) })
          .where(and(eq(financeBudget.workspaceId, workspaceId), eq(financeBudget.categoryId, categoryId), eq(financeBudget.month, month)));
      }
      for (const rule of rules) await tx.update(financeRule).set({ amountOver: convert(rule.amount!) }).where(eq(financeRule.id, rule.id));
    });
  });
}
