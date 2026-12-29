import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { financeAccount, financeEntry, financeEntryTag, financePosting } from "@/db/schema";
import { categoryIcon, displaySign } from "@/lib/accounts";
import { addMonths, formatMonth, formatShortMonth, monthStart, type IsoDate } from "@/lib/dates";
import type { Format } from "@/lib/format";
import { toUnits } from "@/lib/money";
import { datedConverter, payeeIs } from "@/server/queries";

/** What to look at: one category, one payee's entries, one tag's, or all of it (for the lists). */
export type ActivityOf = { categoryId: string } | { payee: string } | { tagId: string } | { everything: true };

export type ActivityLine = {
  entryId: string;
  date: IsoDate;
  type: "income" | "expense";
  categoryId: string;
  category: string;
  icon: string;
  payee: string;
  /** In the base currency, positive as income or spending; a refund is negative spending. */
  units: bigint;
};

/** Every category line of the matching entries, in the base currency at each day's rate. */
export async function activity(workspaceId: string, of: ActivityOf, baseCurrency: string) {
  const rows = await db
    .select({
      entryId: financeEntry.id,
      date: financeEntry.date,
      payee: financeEntry.counterparty,
      categoryId: financeAccount.id,
      category: financeAccount.name,
      kind: financeAccount.kind,
      icon: financeAccount.icon,
      type: financeAccount.type,
      amount: financePosting.amount,
      currency: financePosting.currency,
    })
    .from(financePosting)
    .innerJoin(financeAccount, eq(financeAccount.id, financePosting.accountId))
    .innerJoin(financeEntry, eq(financeEntry.id, financePosting.entryId))
    .where(
      and(
        eq(financePosting.workspaceId, workspaceId),
        inArray(financeAccount.type, ["income", "expense"]),
        "categoryId" in of ? eq(financeAccount.id, of.categoryId) : undefined,
        "payee" in of ? payeeIs(of.payee) : undefined,
        "tagId" in of
          ? inArray(financeEntry.id, db.select({ id: financeEntryTag.entryId }).from(financeEntryTag).where(eq(financeEntryTag.tagId, of.tagId)))
          : undefined,
      ),
    );
  const dated = await datedConverter(workspaceId);
  const lines: ActivityLine[] = [];
  const missing = new Set<string>();
  for (const row of rows) {
    const type = row.type as "income" | "expense";
    const [currency, units] = dated(toUnits(row.amount) * displaySign(type), row.currency, row.date);
    if (currency !== baseCurrency) {
      missing.add(currency);
      continue;
    }
    lines.push({
      entryId: row.entryId,
      date: row.date,
      type,
      categoryId: row.categoryId,
      category: row.category,
      icon: categoryIcon(row.icon, row.kind),
      payee: row.payee ?? "",
      units,
    });
  }
  return { lines, missing: [...missing] };
}

export const total = (lines: ActivityLine[]) => lines.reduce((sum, line) => sum + line.units, 0n);

/** A payee or tag is nearly always one direction; its figures follow the one with more lines. */
export const mainType = (lines: ActivityLine[]) =>
  lines.filter((line) => line.type === "income").length > lines.length / 2 ? "income" : "expense";

/** For the payee list, by lower-cased name: which way each payee's money goes, and this year's total. */
export function payeeSummaries(lines: ActivityLine[], today: IsoDate) {
  const byPayee = Map.groupBy(lines, (line) => line.payee.toLowerCase());
  return new Map(
    [...byPayee].map(([name, all]) => {
      const type = mainType(all);
      const own = all.filter((line) => line.type === type);
      const year = total(own.filter((line) => line.date.slice(0, 4) === today.slice(0, 4)));
      return [name, { type, year }] as const;
    }),
  );
}

/** The last twelve months, oldest first, as bars: one series for each type that has anything. */
export function monthlyBars(lines: ActivityLine[], today: IsoDate, baseCurrency: string, format: Format) {
  const types = (["expense", "income"] as const).filter((type) => lines.some((line) => line.type === type));
  const months = Array.from({ length: 12 }, (_, i) => addMonths(monthStart(today), i - 11));
  const data = months.map((month) => {
    const inMonth = lines.filter((line) => line.date.slice(0, 7) === month.slice(0, 7));
    const values = types.map((type) => total(inMonth.filter((line) => line.type === type)));
    return {
      key: month,
      label: formatShortMonth(month),
      title: formatMonth(month),
      values: values.map((units) => Number(units / 100n) / 100),
      formatted: values.map((units) => format.money(units, baseCurrency)),
    };
  });
  const series = types.map((type) =>
    type === "income" ? { label: "Received", className: "bg-chart-2" } : { label: "Spent", className: "bg-chart-1" },
  );
  return { data, series };
}

/** Totals by a key of the lines, largest first. */
export function largest(lines: ActivityLine[], key: (line: ActivityLine) => string, limit = 5) {
  const sums = new Map<string, { line: ActivityLine; units: bigint }>();
  for (const line of lines) {
    const found = sums.get(key(line));
    if (found) found.units += line.units;
    else sums.set(key(line), { line, units: line.units });
  }
  return [...sums.values()].sort((a, b) => (b.units > a.units ? 1 : b.units < a.units ? -1 : 0)).slice(0, limit);
}
