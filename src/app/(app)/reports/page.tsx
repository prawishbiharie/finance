import { ChartPie } from "lucide-react";
import Link from "next/link";

import { BarChart, type ChartDatum } from "@/components/charts/bar-chart";
import { ShareBar } from "@/components/charts/chart-parts";
import { categoryColor } from "@/components/charts/categorical";
import { DonutChart } from "@/components/charts/donut-chart";
import { AppPage } from "@/components/layout/app-page";
import { MissingRates } from "@/components/missing-rates";
import { Money } from "@/components/money";
import { PeriodButton } from "@/components/reports/period-button";
import { SegmentedNav } from "@/components/segmented-nav";
import { StatTile } from "@/components/stat-tile";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EditOnly } from "@/components/workspace";
import { addMonths, formatMonth, formatShortMonth, isIsoDate, monthRange, monthsBetween, monthStart, type IsoDate } from "@/lib/dates";
import { transactionsHref } from "@/lib/entry-filters";
import { percentOf } from "@/lib/percent";
import { getFormat } from "@/server/format";
import { breakdownInBase, latestRates, monthlyFlows, requireFinance, toBase } from "@/server/queries";

export const metadata = { title: "Reports" };

const ranges = [
  { value: "month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "3m", label: "3 months" },
  { value: "12m", label: "12 months" },
  { value: "year", label: "This year" },
  { value: "last-year", label: "Last year" },
] as const;
type Range = (typeof ranges)[number]["value"] | "custom";

function rangeDates(range: Range, today: IsoDate, custom: { from?: string; to?: string }): { from: IsoDate; to: IsoDate } {
  const year = Number(today.slice(0, 4));
  switch (range) {
    case "month":
      return { from: monthStart(today), to: monthRange(today).end };
    case "last-month": {
      const { start, end } = monthRange(addMonths(today, -1, 1));
      return { from: start, to: end };
    }
    case "3m":
      return { from: addMonths(monthStart(today), -2), to: monthRange(today).end };
    case "year":
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    case "last-year":
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
    case "custom":
      return { from: custom.from!, to: custom.to! };
    default:
      return { from: addMonths(monthStart(today), -11), to: monthRange(today).end };
  }
}

const major = (units: bigint) => Number(units) / 10_000;

/** Spending or income for any period, per category or payee, with its trend per month. */
export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const format = await getFormat();
  const params = await searchParams;
  const { workspaceId, settings, today } = await requireFinance();
  const base = settings.baseCurrency;

  const type = params.type === "income" ? "income" : "expense";
  const by = params.by === "payee" ? "payee" : "category";
  const custom = { from: isIsoDate(params.from) ? params.from : undefined, to: isIsoDate(params.to) ? params.to : undefined };
  const hasCustom = Boolean(custom.from && custom.to && custom.from <= custom.to);
  const range: Range = hasCustom ? "custom" : (ranges.find((r) => r.value === params.range)?.value ?? "12m");
  const { from, to } = rangeDates(range, today, custom);
  // The trend shows at most three years of months.
  const trendFrom = monthsBetween(from, to) > 35 ? addMonths(monthStart(to), -35) : from;

  const rates = await latestRates(workspaceId, base);
  const [result, allMonths] = await Promise.all([
    breakdownInBase(workspaceId, { from, to, type, by }, base, rates),
    monthlyFlows(workspaceId, from, to),
  ]);
  const items = result.items.filter((item) => item.units !== 0n);
  const missing = new Set(result.missing);
  const months = allMonths.filter((m) => m.month >= monthStart(trendFrom));
  // The average counts months that have happened, from the first with anything recorded.
  const averageFrom = allMonths.find((m) => m.income.size > 0 || m.expenses.size > 0)?.month ?? from;
  const monthCount = Math.max(1, monthsBetween(averageFrom, to > today ? today : to) + 1);
  const { entries, refunded } = result;
  const largest = items[0];
  const positive = items.filter((item) => item.units > 0n);
  const max = positive[0]?.units ?? 0n;
  // Shares are of what was spent, without the refunds that exceed it.
  const whole = positive.reduce((sum, item) => sum + item.units, 0n);
  const below = items.filter((item) => item.units < 0n);

  const spending = type === "expense";
  // A category keeps its saved colour; payees have none, so they take colours in order of size.
  const colorOf = (item: (typeof items)[number]) =>
    categoryColor(type, by === "category" ? item.color : (items.indexOf(item) % (spending ? 12 : 5)) + 1);
  const noun = spending ? "spending" : "income";
  const color = spending ? "bg-chart-1" : "bg-chart-2";
  const trend: ChartDatum[] = months.map((m) => {
    const totals = toBase(spending ? m.expenses : m.income, base, rates);
    totals.missing.forEach((c) => missing.add(c));
    return {
      key: m.month,
      label: formatShortMonth(m.month),
      title: formatMonth(m.month),
      values: [major(totals.total)],
      formatted: [format.money(totals.total, base)],
    };
  });

  const href = (next: Partial<{ type: string; by: string; range: string }>) => {
    const p = new URLSearchParams();
    const t = next.type ?? (spending ? "spending" : "income");
    if (t === "income") p.set("type", "income");
    if ((next.by ?? by) === "payee") p.set("by", "payee");
    const r = next.range ?? range;
    if (r === "custom") {
      p.set("from", from);
      p.set("to", to);
    } else if (r !== "12m") p.set("range", r);
    const query = p.toString();
    return query ? `/reports?${query}` : "/reports";
  };
  // There is no filter for having no payee.
  const hrefOf = (item: (typeof items)[number]) =>
    item.accountId || item.name ? transactionsHref({ ...(item.accountId ? { accountId: item.accountId } : { payee: item.name }), from, to }) : undefined;

  return (
    <AppPage
      title="Reports"
      tabs={[
        { href: href({ type: "spending" }), label: "Spending", active: spending },
        { href: href({ type: "income" }), label: "Income", active: !spending },
      ]}
      tabsAtEnd
      actions={
        <PeriodButton
          current={ranges.find((r) => r.value === range)?.label ?? `${format.date(from)} – ${format.date(to)}`}
          presets={ranges.map((r) => ({ href: href({ range: r.value }), label: r.label, active: range === r.value }))}
          from={from}
          to={to}
          hidden={{ ...(spending ? {} : { type: "income" }), ...(by === "payee" ? { by: "payee" } : {}) }}
        />
      }
    >
      <section aria-label="Summary" className="grid grid-cols-1 min-[26rem]:grid-cols-2 gap-3 xl:grid-cols-4 lg:gap-4">
        <StatTile
          label={spending ? "Total spent" : "Total received"}
          value={<Money value={result.total} currency={base} />}
          note={refunded > 0n ? `After ${format.money(refunded, base)} refunded` : undefined}
        />
        <StatTile
          label="Per month"
          value={<Money value={result.total / BigInt(monthCount)} currency={base} />}
          note={`Average over ${monthCount} month${monthCount === 1 ? "" : "s"}`}
        />
        <StatTile label="Transactions" value={format.count(entries)} note={`With ${noun}`} />
        <StatTile
          label={by === "category" ? "Largest category" : "Largest payee"}
          value={<span className="block truncate">{largest ? largest.name || "No payee" : "—"}</span>}
          note={largest ? format.money(largest.units, base) : undefined}
        />
      </section>

      <MissingRates currencies={missing} base={base} />

      {items.length === 0 ? (
        <EmptyState
          icon={<ChartPie className="size-5" />}
          title={`No ${noun} in this period`}
          description={<EditOnly fallback="Pick another period.">Pick another period, or record transactions to see them here.</EditOnly>}
        />
      ) : (
        <>
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <CardTitle>
                  {spending ? "Spending" : "Income"} by {by}
                </CardTitle>
                <CardDescription>
                  {format.date(from)} – {format.date(to)}. Transfers between your own accounts are left out.
                </CardDescription>
              </div>
              <SegmentedNav
                label="Group by"
                items={[
                  { href: href({ by: "category" }), label: "By category", active: by === "category" },
                  { href: href({ by: "payee" }), label: "By payee", active: by === "payee" },
                ]}
              />
            </CardHeader>
            <CardContent>
              <DonutChart
                label={`${spending ? "Spending" : "Income"} by ${by}`}
                total={format.money(result.total, base)}
                formatAmount={(units) => format.money(units, base)}
                items={items.map((item) => ({
                  key: item.id,
                  label: item.name || "No payee",
                  icon: item.icon,
                  units: item.units,
                  formatted: format.money(item.units, base),
                  href: hrefOf(item),
                  color: colorOf(item),
                }))}
              />
              {below.length > 0 && (
                <p className="mt-4 text-xs text-muted-foreground">
                  The total is after {format.money(-below.reduce((sum, item) => sum + item.units, 0n), base)} more refunded than spent on{" "}
                  {below.map((item) => item.name || "No payee").join(", ")}, which the ring leaves out.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{spending ? "Spending" : "Income"} per month</CardTitle>
            </CardHeader>
            <CardContent>
              <BarChart
                label={`${spending ? "Spending" : "Income"} per month`}
                currency={base}
                tableHeading="Month"
                series={[{ label: spending ? "Spending" : "Income", className: color }]}
                data={trend}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>By {by}</CardTitle>
              <CardAction className="text-sm leading-5 text-muted-foreground">
                {items.length} {by === "category" ? (items.length === 1 ? "category" : "categories") : items.length === 1 ? "payee" : "payees"}
              </CardAction>
            </CardHeader>
            <CardContent className="px-2 sm:px-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{by === "category" ? "Category" : "Payee"}</TableHead>
                    <TableHead className="hidden w-[30%] sm:table-cell">
                      <span className="sr-only">Share</span>
                    </TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Share</TableHead>
                    <TableHead className="hidden text-right md:table-cell">Transactions</TableHead>
                    <TableHead className="hidden text-right md:table-cell">Per month</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const share = item.units > 0n ? percentOf(item.units, whole) : null;
                    const width = max > 0n && item.units > 0n ? (percentOf(item.units, max) ?? 0) : 0;
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="max-w-48 truncate">
                          {item.icon && (
                            <span aria-hidden="true" className="mr-2">
                              {item.icon}
                            </span>
                          )}
                          {hrefOf(item) ? (
                            <Link href={hrefOf(item)!} className="hover:underline">
                              {item.name}
                            </Link>
                          ) : (
                            <span className="text-muted-foreground">No payee</span>
                          )}
                        </TableCell>
                        <TableCell className="hidden sm:table-cell" aria-hidden="true">
                          <ShareBar
                            percent={width}
                            className={colorOf(item).fill}
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={item.units} currency={base} />
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {share === null ? "—" : format.percent(share)}
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">
                          {item.entries}
                        </TableCell>
                        <TableCell className="hidden text-right md:table-cell">
                          <Money value={item.units / BigInt(monthCount)} currency={base} className="text-muted-foreground" />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </AppPage>
  );
}
