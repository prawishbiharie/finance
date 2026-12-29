import { use } from "react";

import { CardLink } from "@/components/card-link";
import { LineChart } from "@/components/charts/line-chart";
import { KeyFigure } from "@/components/key-figure";
import { MissingRates } from "@/components/missing-rates";
import { Card, CardAction, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { addDays, addMonths, daysInMonth, formatMonth, monthRange, type IsoDate } from "@/lib/dates";
import { fromUnits } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getFormat } from "@/server/format";
import { toBase, type Amounts, type Rates } from "@/server/queries";

/**
 * Running spending total per day of this month next to last month's, so you can see at a glance
 * whether you are ahead of or behind where you were. Other currencies at the rate of each day.
 */
export function SpendingCard({
  daily,
  today,
  currency,
  rates,
  height = 200,
  note,
}: {
  /** Spending per day, from the first of last month to today. */
  daily: Map<IsoDate, Amounts>;
  today: IsoDate;
  currency: string;
  rates: Rates;
  height?: number;
  /** Which accounts it is narrowed to. */
  note?: string;
}) {
  const format = use(getFormat());
  const current = monthRange(today);
  const previous = monthRange(addMonths(current.start, -1));
  const [year, month] = current.start.split("-").map(Number);
  const [prevYear, prevMonth] = previous.start.split("-").map(Number);
  const length = Math.max(daysInMonth(year, month), daysInMonth(prevYear, prevMonth));
  const dayOfMonth = Number(today.slice(8, 10));

  // Cumulative totals: this month up to today, last month for every day it has.
  const missing = new Set<string>();
  function running(start: IsoDate, end: IsoDate, last: IsoDate) {
    const values: (bigint | null)[] = [];
    let total = 0n;
    for (let i = 0; i < length; i++) {
      const day = addDays(start, i);
      if (day > end || day > last) {
        values.push(null);
        continue;
      }
      const converted = toBase(daily.get(day) ?? new Map(), currency, rates);
      converted.missing.forEach((code) => missing.add(code));
      total += converted.total;
      values.push(total);
    }
    return values;
  }
  const thisMonth = running(current.start, current.end, today);
  const lastMonth = running(previous.start, previous.end, previous.end);

  const spent = thisMonth[dayOfMonth - 1] ?? 0n;
  // Last month at the same point (or its last day, when it was shorter).
  const sameDay = lastMonth[Math.min(dayOfMonth, daysInMonth(prevYear, prevMonth)) - 1] ?? 0n;
  const difference = spent - sameDay;
  const thisLabel = formatMonth(current.start).split(" ")[0];
  const lastLabel = formatMonth(previous.start).split(" ")[0];

  const ticks = [1, 8, 15, 22, length].map((day) => ({ index: day - 1, label: String(day) }));
  const written = (values: (bigint | null)[]) => values.map((v) => (v === null ? null : format.money(v, currency)));

  return (
    <Card>
      <CardHeader>
        <KeyFigure
          heading
          label="Spent so far this month"
          value={format.money(spent, currency)}
          note={
            difference === 0n ? (
              `The same as ${lastLabel} by this day`
            ) : (
              <>
                <span className={cn("font-medium", difference < 0n && "text-success")}>
                  {format.money(difference < 0n ? -difference : difference, currency)} {difference < 0n ? "less" : "more"}
                </span>{" "}
                than {lastLabel} by this day
              </>
            )
          }
        />
        {note && <CardDescription>{note}</CardDescription>}
        <CardAction>
          <CardLink href="/cash-flow">Cash flow</CardLink>
        </CardAction>
      </CardHeader>
      <CardContent>
        <LineChart
          label={`Spending so far in ${formatMonth(current.start)} compared with ${formatMonth(previous.start)}, in ${currency}`}
          titles={Array.from({ length }, (_, i) =>
            i < daysInMonth(year, month) ? `Day ${i + 1} (${format.shortDate(addDays(current.start, i))})` : `Day ${i + 1}`,
          )}
          tableHeading="Day"
          ticks={ticks}
          currency={currency}
          zeroBased
          height={height}
          series={[
            {
              label: thisLabel,
              tone: "primary",
              values: thisMonth.map((v) => (v === null ? null : Number(fromUnits(v)))),
              formatted: written(thisMonth),
            },
            {
              label: lastLabel,
              tone: "reference",
              values: lastMonth.map((v) => (v === null ? null : Number(fromUnits(v)))),
              formatted: written(lastMonth),
            },
          ]}
        />
        <MissingRates variant="note" lead="The chart leaves out" currencies={missing} base={currency} className="mt-3" />
      </CardContent>
    </Card>
  );
}
