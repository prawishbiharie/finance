import { use } from "react";

import { LineChart } from "@/components/charts/line-chart";
import { Delta } from "@/components/money";
import { type IsoDate } from "@/lib/dates";
import { fromUnits } from "@/lib/money";
import { percentOf } from "@/lib/percent";
import { dayTicks } from "@/lib/ranges";
import { getFormat } from "@/server/format";

/**
 * One account's balance at the end of each of `days`, under the balance itself. In the account's
 * own currency and signed like its transactions, so every point is in their Balance column. A
 * goal's page draws its `target` as a dashed line.
 */
export function BalanceChart({
  days,
  balances,
  currency,
  period,
  target,
}: {
  days: IsoDate[];
  balances: bigint[];
  currency: string;
  period: string;
  target?: bigint;
}) {
  const format = use(getFormat());
  const first = balances[0];
  const change = balances[balances.length - 1] - first;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        <Delta value={change} currency={currency} percent={percentOf(change, first < 0n ? -first : first)} arrow className="font-medium" />
        {change !== 0n && ` ${period}`}
      </p>
      <LineChart
        label={`Balance from ${format.date(days[0])} to ${format.date(days[days.length - 1])}, in ${currency}`}
        titles={days.map((day) => format.date(day))}
        ticks={dayTicks(days, format, 6)}
        currency={currency}
        series={[
          {
            label: "Balance",
            tone: "primary",
            values: balances.map((units) => Number(fromUnits(units))),
            formatted: balances.map((units) => format.money(units, currency)),
          },
          ...(target === undefined
            ? []
            : [
                {
                  label: "Target",
                  tone: "reference" as const,
                  values: days.map(() => Number(fromUnits(target))),
                  formatted: days.map(() => format.money(target, currency)),
                },
              ]),
        ]}
      />
    </div>
  );
}
