import { Coins } from "lucide-react";
import Link from "next/link";

import { LineChart } from "@/components/charts/line-chart";
import { AppPage } from "@/components/layout/app-page";
import { Money } from "@/components/money";
import { ConverterButton } from "@/components/rates/converter";
import { AddRateButton, FollowCurrencyButton, UpdateRatesButton } from "@/components/rates/rate-actions";
import { RateChange } from "@/components/rates/rate-change";
import { RowLink } from "@/components/row-link";
import { SegmentedNav } from "@/components/segmented-nav";
import { StatTile } from "@/components/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { addDays, monthStart, type IsoDate } from "@/lib/dates";
import { convert, currencyOptions } from "@/lib/money";
import { compareExchange, holdings, rateRanges, rateSeries, rateSummary, yearRange } from "@/lib/rate-view";
import { rateOn } from "@/lib/rates";
import { getFormat } from "@/server/format";
import { listAccounts, listExchanges, rateHistory, requireFinance } from "@/server/queries";
import { foreignCurrencies } from "@/server/rate-sync";

export const metadata = { title: "Exchange rates" };

export default async function RatesPage({ searchParams }: PageProps<"/exchange-rates">) {
  const format = await getFormat();
  const { workspaceId, settings, today } = await requireFinance();
  const base = settings.baseCurrency;
  const params = await searchParams;
  const [history, accounts, inUse, exchanges] = await Promise.all([
    rateHistory(workspaceId, base),
    listAccounts(workspaceId, { includeArchived: true }),
    foreignCurrencies(workspaceId, base),
    listExchanges(workspaceId),
  ]);
  const held = holdings(accounts);
  // Each account's money converted on its own, as the account list does, then added.
  const perAccount = accounts.map((account) => holdings([account]));
  const worth = (currency: string, rate: string) =>
    perAccount.reduce((sum, one) => sum + convert(one.get(currency) ?? 0n, rate, base), 0n);
  const names = new Map(currencyOptions().map((option) => [option.value, option.label.split(" · ")[1]]));
  // Currencies with a rate of your own stay listed; old fetched rates alone don't keep one here.
  const own = [...history].filter(([, past]) => past.some((rate) => rate.source === "manual")).map(([code]) => code);
  const rows = [...new Set([...inUse, ...own])]
    .map((currency) => {
      const past = history.get(currency) ?? [];
      const summary = rateSummary(past, today);
      const units = held.get(currency) ?? 0n;
      return {
        currency,
        past,
        summary,
        units,
        value: summary && units !== 0n ? worth(currency, summary.rate) : undefined,
        year: yearRange(past, today),
      };
    })
    // What you hold comes first, the largest at the top.
    .sort((a, b) => Number((b.value ?? 0n) - (a.value ?? 0n)) || a.currency.localeCompare(b.currency));

  // What the foreign money is worth now, and what rates alone did to it since a given day.
  const total = rows.reduce((sum, row) => sum + (row.value ?? 0n), 0n);
  const since = (day: IsoDate) =>
    rows.reduce((sum, { currency, past, value }) => {
      // Without a rate that old there is nothing to compare with.
      if (value === undefined || past.length === 0 || past[0].date > day) return sum;
      return sum + value - worth(currency, rateOn(past, day)!.rate);
    }, 0n);
  const monthEnd = addDays(monthStart(today), -1);
  const yearEnd = `${Number(today.slice(0, 4)) - 1}-12-31` as IsoDate;

  const selected = rows.find((row) => row.currency === params.currency) ?? rows.find((row) => row.summary) ?? rows[0];
  const range = rateRanges.find((r) => r.key === params.range) ?? rateRanges[2];
  const points = selected
    ? rateSeries(selected.past, range.days ? addDays(today, -range.days) : ((selected.past[0]?.date ?? today) as IsoDate), today)
    : [];
  const ticks = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])]
    .filter((index) => index >= 0 && index < points.length)
    .map((index) => ({ index, label: format.shortDate(points[index].date) }));

  const converterRates = [
    { code: base, sell: "1", buy: "1" },
    ...rows.flatMap(({ currency, summary }) =>
      summary ? [{ code: currency, sell: summary.rate, buy: summary.buyRate ?? summary.rate }] : [],
    ),
  ];
  const link = (currency: string, key: string) => `/exchange-rates?currency=${currency}&range=${key}`;

  return (
    <AppPage
      title="Exchange rates"
      actions={
        <>
          <UpdateRatesButton />
          {converterRates.length > 1 && <ConverterButton rates={converterRates} />}
          <FollowCurrencyButton />
          <AddRateButton base={base} currencies={rows.map((row) => row.currency)} today={today} />
        </>
      }
    >
      {rows.length === 0 ? (
        <EmptyState
          icon={<Coins className="size-5" />}
          title="No other currencies yet"
          description={`Rates appear once you have money in a currency other than ${base}, or follow one.`}
        />
      ) : (
        <>
          <section aria-label="Your foreign money" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatTile label="Foreign money" value={<Money value={total} currency={base} tone="balance" />} note="What you hold, less what you owe" />
            {(
              [
                ["Rate effect this month", since(monthEnd), monthEnd],
                ["Rate effect this year", since(yearEnd), yearEnd],
              ] as const
            ).map(([label, value, day]) => (
              <StatTile
                key={label}
                label={label}
                value={<Money value={value} currency={base} tone="flow" sign="exceptZero" />}
                note={`On what you hold now, since ${format.nearDate(day, today)}`}
              />
            ))}
          </section>

          {selected && (
            <Card>
              <CardHeader className="flex flex-col gap-3">
                <div className="flex w-full flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-1">
                    <CardTitle className="flex flex-wrap items-center gap-2">
                      {selected.summary ? `1 ${selected.currency} = ${format.rate(selected.summary.rate)} ${base}` : `${selected.currency}: no rate yet`}
                      {selected.summary && <RateChange change={selected.summary.change} />}
                      {selected.summary?.manual && <Badge variant="outline">Your rate</Badge>}
                      {selected.summary?.stale && <Badge variant="warning">Out of date</Badge>}
                    </CardTitle>
                    <CardDescription>
                      {[
                        names.get(selected.currency),
                        selected.summary?.buyRate && `buy at ${format.rate(selected.summary.buyRate)}`,
                        selected.units !== 0n &&
                          `you hold ${format.money(selected.units, selected.currency)}${selected.value === undefined ? "" : ` ≈ ${format.money(selected.value, base)}`}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </CardDescription>
                    {selected.year && (
                      <CardDescription>
                        Past year: low {format.rate(selected.year.low)} · average {format.rate(selected.year.average)} · high{" "}
                        {format.rate(selected.year.high)}
                      </CardDescription>
                    )}
                  </div>
                  <Button variant="outline" size="sm" render={<Link href={`/exchange-rates/${selected.currency}`} />}>
                    Rate history
                  </Button>
                </div>
                <div className="flex w-full flex-wrap justify-between gap-2">
                  <SegmentedNav
                    label="Currency"
                    items={rows.map((row) => ({ href: link(row.currency, range.key), label: row.currency, active: row === selected }))}
                  />
                  <SegmentedNav
                    label="Period"
                    items={rateRanges.map((r) => ({ href: link(selected.currency, r.key), label: r.label, active: r === range }))}
                  />
                </div>
              </CardHeader>
              <CardContent>
                {points.length < 2 ? (
                  <EmptyState title="Not enough rates for a chart yet" className="border-0" />
                ) : (
                  <LineChart
                    label={`${selected.currency} rate in ${base}`}
                    currency={base}
                    precise
                    height={288}
                    titles={points.map((point) => format.date(point.date))}
                    ticks={ticks}
                    series={[
                      {
                        label: `1 ${selected.currency}`,
                        tone: "primary",
                        values: points.map((point) => point.value),
                        formatted: points.map((point) => `${format.rate(point.value)} ${base}`),
                      },
                    ]}
                  />
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Your exchanges</CardTitle>
              <CardDescription>The rate you got on transfers between currencies, against the published rate that day</CardDescription>
            </CardHeader>
            <CardContent>
              {exchanges.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  None yet. Record a transfer between accounts in two currencies, with what arrived, and it shows here.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {exchanges.map((exchange) => {
                    const result = compareExchange(exchange, base, history);
                    const { from, to } = exchange;
                    const difference = result.difference;
                    return (
                      <li key={exchange.id}>
                        <RowLink href={`/transactions/${exchange.id}`} className="-mx-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 py-3">
                          <span className="flex min-w-0 flex-col">
                            <span className="text-sm font-medium">
                              {format.money(from.units, from.currency)} → {format.money(to.units, to.currency)}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">
                              {format.date(exchange.date)} · {from.account} → {to.account}
                            </span>
                          </span>
                          <span className="flex flex-col text-right text-sm tabular-nums">
                            <span>
                              1 {result.quoted} = {format.rate(result.rate)} {result.in}
                            </span>
                            {difference === undefined ? (
                              <span className="text-xs text-muted-foreground">No published rate for that day</span>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                Published {format.rate(result.published!)} ·{" "}
                                {/* Under half a cent either way shows as 0.00, which is neither more nor less. */}
                                {difference > -50n && difference < 50n ? (
                                  "the same"
                                ) : (
                                  <span className={difference < 0n ? "font-medium" : "font-medium text-success"}>
                                    {format.money(difference < 0n ? -difference : difference, base)} {difference < 0n ? "less" : "more"}
                                  </span>
                                )}
                              </span>
                            )}
                          </span>
                        </RowLink>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground">
            Published rates are fetched daily from central banks’ figures through Frankfurter. The percentage beside the rate is the change over 30 days.
          </p>
        </>
      )}
    </AppPage>
  );
}
