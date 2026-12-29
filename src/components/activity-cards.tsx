import { use } from "react";

import { BarChart } from "@/components/charts/bar-chart";
import { Money } from "@/components/money";
import { Pager } from "@/components/pager";
import { EntryList } from "@/components/transactions/entry-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { IsoDate } from "@/lib/dates";
import { monthlyBars, total, type ActivityLine } from "@/server/activity";
import { getFormat } from "@/server/format";
import type { EntryRow } from "@/server/queries";

/** The last twelve months as bars, with the average over them, or since the first when that is more recent. */
export function MonthlyCard({ lines, today, currency }: { lines: ActivityLine[]; today: IsoDate; currency: string }) {
  const format = use(getFormat());
  const { data, series } = monthlyBars(lines, today, currency, format);
  if (series.length === 0) return null;
  // From the first month with anything, so a new category isn't averaged over empty months before
  // it. One used longer ago than that has had all twelve.
  const older = lines.some((line) => line.date < data[0].key);
  const first = older ? 0 : data.findIndex((month) => month.values.some((value) => value !== 0));
  const months = first < 0 ? 0 : data.length - first;
  const window = lines.filter((line) => line.date >= data[0].key && line.date.slice(0, 7) <= data[11].key.slice(0, 7));
  const averages = (["expense", "income"] as const).flatMap((type) => {
    const sum = total(window.filter((line) => line.type === type));
    return sum !== 0n && months > 0 ? [`${type === "income" ? "received" : "spent"} ${format.money(sum / BigInt(months), currency)}`] : [];
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Last 12 months</CardTitle>
        {averages.length > 0 && <CardDescription>On average a month{first > 0 && ` since ${data[first].title}`}: {averages.join(", ")}.</CardDescription>}
      </CardHeader>
      <CardContent>
        <BarChart label="Amount per month" currency={currency} tableHeading="Month" series={series} data={data} />
      </CardContent>
    </Card>
  );
}

/** A short ranked list: what most of the money went on. */
export function TopCard({
  title,
  rows,
  currency,
  empty,
}: {
  title: string;
  rows: { key: string; name: React.ReactNode; units: bigint }[];
  currency: string;
  /** Said when there is nothing to rank; without it there is no card then. */
  empty?: string;
}) {
  if (rows.length === 0 && !empty) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 && <p className="text-sm text-muted-foreground">{empty}</p>}
        <ul className="divide-y divide-border text-sm">
          {rows.map((row) => (
            <li key={row.key} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 truncate">{row.name}</span>
              <Money value={row.units} currency={currency} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function EntriesCard({
  entries,
  page,
  pages,
  basePath,
  params = {},
  showPayee,
}: {
  entries: EntryRow[];
  page: number;
  pages: number;
  basePath: string;
  params?: Record<string, string>;
  showPayee?: boolean;
}) {
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Transactions</CardTitle>
        </CardHeader>
        <CardContent className="px-2 pb-2 sm:px-3 sm:pb-3">
          {entries.length ? (
            <EntryList entries={entries} showPayee={showPayee} />
          ) : (
            <p className="px-3 pb-3 text-sm text-muted-foreground">No transactions yet.</p>
          )}
        </CardContent>
      </Card>
      <Pager page={page} pages={pages} params={params} basePath={basePath} />
    </>
  );
}
