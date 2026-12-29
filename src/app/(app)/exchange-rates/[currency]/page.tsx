import { notFound } from "next/navigation";

import { HistoryButton } from "@/components/audit/history-link";
import { LineChart } from "@/components/charts/line-chart";
import { AppPage } from "@/components/layout/app-page";
import { Money } from "@/components/money";
import { AddRateButton, DeleteRateButton, UnfollowButton, UseAutomaticButton } from "@/components/rates/rate-actions";
import { RateChange } from "@/components/rates/rate-change";
import { SegmentedNav } from "@/components/segmented-nav";
import { StatTile } from "@/components/stat-tile";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addDays, type IsoDate } from "@/lib/dates";
import type { Format } from "@/lib/format";
import { convert, isCurrency } from "@/lib/money";
import { holdings, rateRanges, rateSeries, rateSummary } from "@/lib/rate-view";
import { getFormat } from "@/server/format";
import { listAccounts, listOwnRates, rateHistory, requireFinance, watchedCurrencies } from "@/server/queries";

export async function generateMetadata({ params }: PageProps<"/exchange-rates/[currency]">) {
  const { currency } = await params;
  const { settings } = await requireFinance();
  return { title: isCurrency(currency) ? `${currency} in ${settings.baseCurrency}` : "Exchange rate" };
}

/** When one of your rates stopped or stops applying; `rates` is newest first. */
function ownRateUntil(rates: { date: string; endDate: string | null }[], i: number, today: string, format: Format) {
  const { date, endDate } = rates[i];
  // A later rate of your own takes over, unless this one was ended before that.
  const next = i > 0 ? rates[i - 1].date : undefined;
  const until = endDate && (!next || endDate < next) ? endDate : next;
  if (date > today) return "Not started";
  return until ? format.date(until as IsoDate) : "In use";
}

export default async function CurrencyRatePage({ params, searchParams }: PageProps<"/exchange-rates/[currency]">) {
  const format = await getFormat();
  const { currency } = await params;
  const { workspaceId, settings, today } = await requireFinance();
  const base = settings.baseCurrency;
  if (!isCurrency(currency) || currency === base) notFound();

  const [history, own, watched, accounts] = await Promise.all([
    rateHistory(workspaceId, base),
    listOwnRates(workspaceId, base, currency),
    watchedCurrencies(workspaceId),
    listAccounts(workspaceId, { includeArchived: true }),
  ]);
  const chosen = (await searchParams).range;
  const range = rateRanges.find((r) => r.key === chosen) ?? rateRanges[1];
  const past = history.get(currency) ?? [];
  const summary = rateSummary(past, today);
  const points = rateSeries(past, range.days ? addDays(today, -range.days) : (past[0]?.date as typeof today) ?? today, today);
  const units = holdings(accounts).get(currency) ?? 0n;
  const ticks = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])]
    .filter((index) => index >= 0 && index < points.length)
    .map((index) => ({ index, label: format.shortDate(points[index].date) }));

  return (
    <AppPage
      section={{ label: "Exchange rates", href: "/exchange-rates" }}
      title={`${currency} in ${base}`}
      actions={
        <>
          <HistoryButton filters={{ type: "rate", q: currency }} name={currency} />
          {watched.has(currency) && <UnfollowButton currency={currency} />}
          {summary?.manual && <UseAutomaticButton currency={currency} />}
          <AddRateButton base={base} currency={currency} currencies={[currency]} today={today} />
        </>
      }
    >
      <div className="grid grid-cols-1 min-[26rem]:grid-cols-2 gap-4 xl:grid-cols-4">
        <StatTile
          label={summary?.buyRate ? "You get (selling)" : "Today"}
          value={summary ? `${format.rate(summary.rate)} ${base}` : "—"}
          note={summary ? `${summary.manual ? "Your rate" : "Fetched"}, from ${format.date(summary.date)}` : "No rate yet"}
        />
        <StatTile
          label="You pay (buying)"
          value={summary ? `${format.rate(summary.buyRate ?? summary.rate)} ${base}` : "—"}
          note={summary?.buyRate ? "Your rate" : "Same as selling"}
        />
        <StatTile label="30-day change" value={<RateChange change={summary?.change ?? null} />} />
        <StatTile
          label="You hold"
          value={<Money value={units} currency={currency} />}
          note={
            summary && (
              <Money
                value={accounts.reduce((sum, account) => sum + convert(holdings([account]).get(currency) ?? 0n, summary.rate, base), 0n)}
                currency={base}
              />
            )
          }
        />
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>
            1 {currency} in {base}
          </CardTitle>
          <SegmentedNav
            label="Period"
            items={rateRanges.map((r) => ({ href: `/exchange-rates/${currency}?range=${r.key}`, label: r.label, active: r === range }))}
          />
        </CardHeader>
        <CardContent>
          {points.length < 2 ? (
            <EmptyState title="Not enough rates for a chart yet" className="border-0" />
          ) : (
            <LineChart
              label={`${currency} rate in ${base}`}
              currency={base}
              precise
              height={288}
              titles={points.map((point) => format.date(point.date))}
              ticks={ticks}
              series={[
                {
                  label: `1 ${currency}`,
                  tone: "primary",
                  values: points.map((point) => point.value),
                  formatted: points.map((point) => `${format.rate(point.value)} ${base}`),
                },
              ]}
            />
          )}
        </CardContent>
      </Card>

      {own.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Your rates</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>From</TableHead>
                  <TableHead>You get</TableHead>
                  <TableHead>You pay</TableHead>
                  <TableHead>Until</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {own.map((rate, i) => (
                  <TableRow key={rate.id}>
                    <TableCell>{format.date(rate.date)}</TableCell>
                    <TableCell className="tabular-nums">{format.rate(rate.rate)}</TableCell>
                    <TableCell className="tabular-nums">{rate.buyRate ? format.rate(rate.buyRate) : "—"}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {ownRateUntil(own, i, today, format)}
                    </TableCell>
                    <TableCell>
                      <DeleteRateButton id={rate.id} label={`${currency} ${rate.date}`} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </AppPage>
  );
}
