import Link from "next/link";

import { MonthlyCard, TopCard } from "@/components/activity-cards";
import { DetailLayout } from "@/components/detail-page";
import { MeterBar } from "@/components/meter-bar";
import { MissingRates } from "@/components/missing-rates";
import { Money } from "@/components/money";
import { StatTile } from "@/components/stat-tile";
import { formatMonth, monthStart, type IsoDate } from "@/lib/dates";
import { monthPassed, spendingTone } from "@/lib/pace";
import { payeeHref } from "@/lib/payees";
import { activity, largest, total } from "@/server/activity";
import { getFormat } from "@/server/format";
import { budgetFor } from "@/server/queries";

/** A category at a glance: this month against its budget, the year, and who the money goes to. */
export async function CategoryOverview({
  workspaceId,
  id,
  type,
  baseCurrency,
  today,
  children,
}: {
  workspaceId: string;
  id: string;
  type: "expense" | "income";
  baseCurrency: string;
  today: IsoDate;
  /** Its transactions. */
  children: React.ReactNode;
}) {
  const format = await getFormat();
  const [{ lines, missing }, budget] = await Promise.all([
    activity(workspaceId, { categoryId: id }, baseCurrency),
    budgetFor(workspaceId, id, monthStart(today)),
  ]);
  const month = total(lines.filter((line) => line.date.slice(0, 7) === today.slice(0, 7)));
  const year = total(lines.filter((line) => line.date.slice(0, 4) === today.slice(0, 4)));
  const named = lines.filter((line) => line.payee && line.date.slice(0, 4) === today.slice(0, 4));

  return (
    <div className="flex flex-col gap-6">
      <MissingRates currencies={missing} base={baseCurrency} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4">
        <StatTile label={type === "income" ? "Received" : "Spent"} value={<Money value={month} currency={baseCurrency} />} note={formatMonth(today)} />
        <StatTile
          label="Budget"
          href="/budget"
          value={budget === null ? "Not set" : <Money value={budget} currency={baseCurrency} />}
          note={
            budget !== null && (
              <span className="flex flex-col gap-1.5">
                <MeterBar
                  value={month}
                  max={budget}
                  label="Budget used"
                  tone={type === "income" ? "good" : spendingTone(month, budget, monthPassed(monthStart(today), today))}
                />
                {month > budget ? `${format.money(month - budget, baseCurrency)} over` : `${format.money(budget - month, baseCurrency)} left`}
              </span>
            )
          }
        />
        <StatTile label="This year" value={<Money value={year} currency={baseCurrency} />} note={today.slice(0, 4)} />
      </div>
      <DetailLayout
        side={
          <TopCard
            title={type === "income" ? "Top payers this year" : "Top payees this year"}
            currency={baseCurrency}
            empty="None yet."
            rows={largest(named, (line) => line.payee).map(({ line, units }) => ({
              key: line.payee,
              name: (
                <Link href={payeeHref(line.payee)} className="hover:underline">
                  {line.payee}
                </Link>
              ),
              units,
            }))}
          />
        }
        below={children}
      >
        <MonthlyCard lines={lines} today={today} currency={baseCurrency} />
      </DetailLayout>
    </div>
  );
}
