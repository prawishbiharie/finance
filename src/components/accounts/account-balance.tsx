import { use } from "react";

import { Money, MoneyList } from "@/components/money";
import { getFormat } from "@/server/format";
import { toBase, type AccountWithBalance, type Rates } from "@/server/queries";

/**
 * A money account's balance in a list, beside the others: what is owed on a card or loan shows as
 * a minus, and another currency has its value in the base currency underneath.
 */
export function AccountBalance({
  account,
  base,
  rates,
  note,
}: {
  account: AccountWithBalance;
  base: string;
  rates: Rates;
  /** A few words under the amount, after its value in the base currency. */
  note?: string;
}) {
  const format = use(getFormat());
  const sign = account.type === "liability" ? -1n : 1n;
  const balances = new Map([...account.balances].map(([currency, units]) => [currency, units * sign]));
  const converted = toBase(balances, base, rates);
  const foreign = [...balances].some(([currency, units]) => currency !== base && units !== 0n);
  const under = [foreign && converted.missing.length === 0 ? `≈ ${format.money(converted.total, base)}` : "", note ?? ""]
    .filter(Boolean)
    .join(" · ");
  return (
    <span className="flex flex-col items-end">
      {balances.size ? (
        <MoneyList amounts={balances} tone={account.type === "liability" ? "none" : "balance"} className="text-sm font-medium" />
      ) : (
        <Money value={0n} currency={account.currency ?? base} className="text-sm text-muted-foreground" />
      )}
      {under && <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{under}</span>}
    </span>
  );
}
