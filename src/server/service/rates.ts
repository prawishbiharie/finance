import "server-only";

import { and, eq, isNull, lte } from "drizzle-orm";
import type { z } from "zod";

import { financeRate, financeWatchedCurrency } from "@/db/schema/ledger";
import { storedRate } from "@/lib/rates";
import type { rateSchema } from "@/lib/schemas";
import { change } from "@/server/audit";

import { FinanceError } from "./core";
import { getSettings } from "./settings";

/** Saves your own rate, in force from its date until a later one (replaces the same day). */
export async function setRate(workspaceId: string, input: z.output<typeof rateSchema>) {
  const settings = await getSettings(workspaceId);
  if (!settings) throw new FinanceError("Finance is not set up yet.");
  if (input.currency === settings.baseCurrency) throw new FinanceError("Pick a currency other than your base currency.");
  const values = {
    workspaceId,
    currency: input.currency,
    baseCurrency: settings.baseCurrency,
    rate: storedRate(input.rate, input.perBase),
    buyRate: input.buyRate ? storedRate(input.buyRate, input.perBase) : null,
    date: input.date,
    source: "manual" as const,
    endDate: null,
  };
  await change("rate.set", (tx) =>
    tx
      .insert(financeRate)
      .values(values)
      .onConflictDoUpdate({
        target: [financeRate.workspaceId, financeRate.currency, financeRate.baseCurrency, financeRate.date, financeRate.source],
        set: { rate: values.rate, buyRate: values.buyRate, endDate: null },
      }),
  );
}

/** Ends your own rate for a currency: fetched rates apply again from `day`. */
export async function releaseRate(workspaceId: string, currency: string, day: string) {
  await change("rate.release", (tx) =>
    tx
      .update(financeRate)
      .set({ endDate: day })
      .where(
        and(
          eq(financeRate.workspaceId, workspaceId),
          eq(financeRate.currency, currency),
          eq(financeRate.source, "manual"),
          isNull(financeRate.endDate),
          lte(financeRate.date, day),
        ),
      ),
  );
}

export async function followCurrency(workspaceId: string, currency: string) {
  const settings = await getSettings(workspaceId);
  if (!settings) throw new FinanceError("Finance is not set up yet.");
  if (currency === settings.baseCurrency) throw new FinanceError("Pick a currency other than your base currency.");
  await change("currency.follow", (tx) => tx.insert(financeWatchedCurrency).values({ workspaceId, currency }).onConflictDoNothing());
}

export async function unfollowCurrency(workspaceId: string, currency: string) {
  await change("currency.unfollow", (tx) =>
    tx.delete(financeWatchedCurrency).where(and(eq(financeWatchedCurrency.workspaceId, workspaceId), eq(financeWatchedCurrency.currency, currency))),
  );
}

export async function deleteRate(workspaceId: string, id: string) {
  await change("rate.delete", (tx) => tx.delete(financeRate).where(and(eq(financeRate.id, id), eq(financeRate.workspaceId, workspaceId))));
}
