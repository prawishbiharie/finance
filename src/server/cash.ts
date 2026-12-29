import "server-only";

import type { IsoDate } from "@/lib/dates";
import { unitsInBase, upcoming, worthInBase, type AccountWithBalance, type Rates } from "@/server/queries";

export const cashKinds = ["bank", "cash", "prepaid"];

/**
 * Cash in hand and what is expected to move it up to `until`: recurring items and dated bills
 * and invoices, in the base currency. What goes on a card or into savings leaves cash alone.
 * `chosen` narrows it to some of `accounts`. The dashboard's chart and the warnings share it.
 */
export async function cashOutlook({
  workspaceId,
  accounts,
  chosen = accounts,
  base,
  today,
  until,
  rates,
}: {
  workspaceId: string;
  accounts: AccountWithBalance[];
  chosen?: AccountWithBalance[];
  base: string;
  today: IsoDate;
  until: IsoDate;
  rates: Rates;
}) {
  const list = chosen.filter((a) => cashKinds.includes(a.kind));
  const ids = new Set(list.map((a) => a.id));
  const other = new Set(accounts.filter((a) => !ids.has(a.id)).map((a) => a.id));
  const due = await upcoming(workspaceId, today, until);
  const missing = new Set<string>();
  let undated = 0;
  let late = 0;
  const events = due.flatMap((row) => {
    if (!row.date) {
      undated++;
      return [];
    }
    const accountId = row.recurring?.row.accountId ?? undefined;
    if (row.date > until || (accountId && other.has(accountId))) return [];
    // Money that should have come in already can't be counted on for today.
    if (row.type === "income" && row.date < today) {
      late++;
      return [];
    }
    const value = unitsInBase(row.amount, row.currency, base, rates);
    if (value === undefined) {
      missing.add(row.currency);
      return [];
    }
    return [{ date: row.date, units: row.type === "income" ? value : -value, name: row.name, accountId, recurring: Boolean(row.recurring) }];
  });
  const cash = worthInBase(list, base, rates);
  cash.missing.forEach((code) => missing.add(code));
  return { list, due, events, undated, late, cash: cash.total, missing };
}
