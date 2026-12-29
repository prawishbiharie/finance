import "server-only";

import { and, eq, max, min } from "drizzle-orm";

import { db } from "@/db";
import { financeAccount, financeEntry, financeGoal, financePosting, financeRate, financeRecurring, financeWatchedCurrency } from "@/db/schema/ledger";
import { addDays, today } from "@/lib/dates";
import { logger } from "@/lib/logger";
import { feedRates, feedUrl, missingFrom } from "@/lib/rate-feed";
import { getSettings } from "@/server/service";

/** Rates for a day appear during that day, and some not at all: don't ask again for a while. */
const RETRY_AFTER = 6 * 60 * 60 * 1000;
const globalForRates = globalThis as unknown as { rateAttempts?: Map<string, number> };
const attempts = (globalForRates.rateAttempts ??= new Map());

/** Every currency the books hold money in or follow, other than the base currency. */
export async function foreignCurrencies(workspaceId: string, base: string) {
  const rows = await Promise.all(
    [financeAccount, financePosting, financeRecurring, financeGoal, financeWatchedCurrency].map((table) =>
      db.selectDistinct({ currency: table.currency }).from(table).where(eq(table.workspaceId, workspaceId)),
    ),
  );
  return [...new Set(rows.flat().flatMap((row) => (row.currency && row.currency !== base ? [row.currency] : [])))].sort();
}

/**
 * Fetches the daily rates still missing, from the first transaction (at least a year back, for the
 * charts) to today. Your own rates are kept apart and never touched. `force` skips the waiting
 * time between tries. Returns how many rates were added; throws when the feed can't be reached.
 */
export async function syncRates(workspaceId: string, { force = false } = {}) {
  const settings = await getSettings(workspaceId);
  if (!settings) return 0;
  const base = settings.baseCurrency;
  const day = today(settings.timeZone);

  const currencies = await foreignCurrencies(workspaceId, base);
  if (currencies.length === 0) return 0;
  const [[entries], stored] = await Promise.all([
    db.select({ first: min(financeEntry.date) }).from(financeEntry).where(eq(financeEntry.workspaceId, workspaceId)),
    db
      .select({ currency: financeRate.currency, first: min(financeRate.date), last: max(financeRate.date) })
      .from(financeRate)
      .where(and(eq(financeRate.workspaceId, workspaceId), eq(financeRate.baseCurrency, base), eq(financeRate.source, "auto")))
      .groupBy(financeRate.currency),
  ]);
  const yearAgo = addDays(day, -365);
  const start = entries.first && entries.first < yearAgo ? entries.first : yearAgo;
  const known = new Map(stored.map((row) => [row.currency, { first: row.first!, last: row.last! }]));
  const wanted = currencies.flatMap((currency) => {
    const from = missingFrom(known.get(currency), start, day);
    return from ? [{ currency, from }] : [];
  });
  if (wanted.length === 0) return 0;

  const key = [workspaceId, base, ...wanted.map((w) => `${w.currency}${w.from}`)].join(":");
  if (!force && Date.now() - (attempts.get(key) ?? 0) < RETRY_AFTER) return 0;
  attempts.set(key, Date.now());

  const fetched = await Promise.all(
    wanted.map(async ({ currency, from }) => {
      const response = await fetch(feedUrl(currency, base, from, day), { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      // A currency the feed doesn't have must not stop the others.
      if (!response.ok && response.status < 500 && response.status !== 429) return [];
      if (!response.ok) throw new Error(`the rate feed answered ${response.status}`);
      return feedRates(await response.json());
    }),
  );
  const rows = fetched.flat().map((row) => ({ ...row, workspaceId, baseCurrency: base }));

  let added = 0;
  for (let i = 0; i < rows.length; i += 1000) {
    const inserted = await db.insert(financeRate).values(rows.slice(i, i + 1000)).onConflictDoNothing().returning({ id: financeRate.id });
    added += inserted.length;
  }
  return added;
}

/** For the background: a failed fetch is logged and tried again later. */
export async function syncRatesQuietly(workspaceId: string) {
  try {
    await syncRates(workspaceId);
  } catch (error) {
    logger.warn({ err: error }, "could not fetch exchange rates");
  }
}
