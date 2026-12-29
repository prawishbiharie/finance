import { BarChart, type ChartDatum } from "@/components/charts/bar-chart";
import { CategoryBars } from "@/components/charts/category-bars";
import { AppPage } from "@/components/layout/app-page";
import { MissingRates } from "@/components/missing-rates";
import { Money } from "@/components/money";
import { PeriodSwitcher } from "@/components/period-switcher";
import { SegmentedNav } from "@/components/segmented-nav";
import { StatTile } from "@/components/stat-tile";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { addMonths, formatMonth, formatShortMonth, monthParam, monthRange, parseMonthParam, type IsoDate } from "@/lib/dates";
import { transactionsHref } from "@/lib/entry-filters";
import { percentOf } from "@/lib/percent";
import { getFormat } from "@/server/format";
import { breakdownInBase, latestRates, monthlyFlows, requireFinance, toBase, type Amounts } from "@/server/queries";

export const metadata = { title: "Cash flow" };

type Period = { key: string; label: string; title: string; start: IsoDate; end: IsoDate; href: string };

function merge(into: Amounts, from: Amounts) {
  for (const [currency, units] of from) into.set(currency, (into.get(currency) ?? 0n) + units);
}

/** Whole-number units of a major unit, for bar heights only. */
const major = (units: bigint) => Number(units) / 10_000;

/** Income against spending per month or year, and where it came from and went for one period. */
export default async function CashFlowPage({ searchParams }: PageProps<"/cash-flow">) {
  const format = await getFormat();
  const params = await searchParams;
  const { workspaceId, settings, today } = await requireFinance();
  const base = settings.baseCurrency;
  const yearly = params.period === "year";
  const by = params.by === "payee" ? "payee" : "category";
  const extra = by === "payee" ? "&by=payee" : "";

  // The selected period and the ones charted before it.
  const thisYear = Number(today.slice(0, 4));
  const year = Math.min(thisYear, Math.max(1970, Math.trunc(Number(params.year)) || thisYear));
  const month = parseMonthParam(params.month) ?? `${monthParam(today)}-01`;
  const selectedMonth = month > today ? `${monthParam(today)}-01` : month;

  const periods: Period[] = yearly
    ? Array.from({ length: 5 }, (_, i) => {
        const y = year - 4 + i;
        return { key: `${y}`, label: `${y}`, title: `${y}`, start: `${y}-01-01`, end: `${y}-12-31`, href: `/cash-flow?period=year&year=${y}${extra}` };
      })
    : Array.from({ length: 12 }, (_, i) => {
        const start = addMonths(selectedMonth, i - 11, 1);
        return {
          key: start,
          label: formatShortMonth(start),
          title: formatMonth(start),
          start,
          end: monthRange(start).end,
          href: `/cash-flow?month=${monthParam(start)}${extra}`,
        };
      });
  const selected = periods[periods.length - 1];
  const length = yearly ? "5 years" : "12 months";

  const [months, rates] = await Promise.all([monthlyFlows(workspaceId, periods[0].start, selected.end), latestRates(workspaceId, base)]);
  const [income, spending] = await Promise.all([
    breakdownInBase(workspaceId, { from: selected.start, to: selected.end, type: "income", by }, base, rates),
    breakdownInBase(workspaceId, { from: selected.start, to: selected.end, type: "expense", by }, base, rates),
  ]);

  const missing = new Set<string>([...income.missing, ...spending.missing]);
  const totals = periods.map((period) => {
    const inc: Amounts = new Map();
    const exp: Amounts = new Map();
    for (const m of months) {
      if (m.month < period.start || m.month > period.end) continue;
      merge(inc, m.income);
      merge(exp, m.expenses);
    }
    const i = toBase(inc, base, rates);
    const e = toBase(exp, base, rates);
    [...i.missing, ...e.missing].forEach((c) => missing.add(c));
    return { period, income: i.total, expenses: e.total };
  });
  const current = totals[totals.length - 1];
  const net = current.income - current.expenses;
  const rate = current.income > 0n ? percentOf(net, current.income) : null;

  const data: ChartDatum[] = totals.map((t) => ({
    key: t.period.key,
    label: t.period.label,
    title: t.period.title,
    values: [major(t.income), major(t.expenses)],
    formatted: [format.money(t.income, base), format.money(t.expenses, base)],
    note: `Saved ${format.money(t.income - t.expenses, base, { sign: "exceptZero" })}`,
    href: t.period.href,
    selected: t.period.key === selected.key,
  }));

  const nextMonth = addMonths(selectedMonth, 1, 1);
  const switcher = yearly ? (
    <PeriodSwitcher
      unit="year"
      label={`${year}`}
      previousHref={`/cash-flow?period=year&year=${year - 1}${extra}`}
      nextHref={year < thisYear ? `/cash-flow?period=year&year=${year + 1}${extra}` : undefined}
    />
  ) : (
    <PeriodSwitcher
      unit="month"
      label={formatMonth(selectedMonth)}
      previousHref={`/cash-flow?month=${monthParam(addMonths(selectedMonth, -1, 1))}${extra}`}
      nextHref={nextMonth <= today ? `/cash-flow?month=${monthParam(nextMonth)}${extra}` : undefined}
    />
  );
  const range = { from: selected.start, to: selected.end };
  // There is no filter for having no payee.
  const hrefFor = (id: string) => (id ? transactionsHref({ ...(by === "category" ? { accountId: id } : { payee: id }), ...range }) : undefined);
  const named = (items: typeof income.items) => items.map((item) => ({ ...item, name: item.name || "No payee" }));
  const selfHref = (next: { period?: string; by?: string }) => {
    const p = new URLSearchParams();
    if ((next.period ?? (yearly ? "year" : "month")) === "year") {
      p.set("period", "year");
      if (yearly) p.set("year", `${year}`);
    } else if (!yearly) p.set("month", monthParam(selectedMonth));
    if ((next.by ?? by) === "payee") p.set("by", "payee");
    const query = p.toString();
    return query ? `/cash-flow?${query}` : "/cash-flow";
  };

  return (
    <AppPage
      title="Cash flow"
      description="What came in against what went out. Transfers between your own accounts are left out."
      actions={switcher}
    >
      <SegmentedNav
        label="Period"
        items={[
          { href: selfHref({ period: "month" }), label: "Monthly", active: !yearly },
          { href: selfHref({ period: "year" }), label: "Yearly", active: yearly },
        ]}
      />

      <Card>
        <CardHeader>
          <CardTitle>{selected.end < today ? `${length} to ${selected.title}` : `Last ${length}`}</CardTitle>
          <CardDescription>Pick a {yearly ? "year" : "month"} to see its details below.</CardDescription>
        </CardHeader>
        <CardContent>
          <BarChart
            label={`Income and expenses per ${yearly ? "year" : "month"}`}
            currency={base}
            tableHeading={yearly ? "Year" : "Month"}
            series={[
              { label: "Income", className: "bg-chart-2" },
              { label: "Expenses", className: "bg-chart-1" },
            ]}
            data={data}
          />
        </CardContent>
      </Card>

      <section aria-label={`${selected.title} summary`} className="grid grid-cols-1 min-[26rem]:grid-cols-2 gap-3 xl:grid-cols-4 lg:gap-4">
        <StatTile label="Income" value={<Money value={current.income} currency={base} />} note={selected.title} />
        <StatTile label="Expenses" value={<Money value={current.expenses} currency={base} />} note={selected.title} />
        <StatTile
          label="Saved"
          value={<Money value={net} currency={base} tone="net" sign="exceptZero" />}
          note="Income minus expenses"
        />
        <StatTile
          label="Savings rate"
          value={rate === null ? "—" : format.percent(rate)}
          note="Of income kept"
        />
      </section>

      <MissingRates currencies={missing} base={base} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{selected.title}</h2>
        <SegmentedNav
          label="Group by"
          items={[
            { href: selfHref({ by: "category" }), label: "By category", active: by === "category" },
            { href: selfHref({ by: "payee" }), label: "By payee", active: by === "payee" },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[
          { title: "Income", data: income, bar: "bg-chart-2", shareOf: "income", empty: "No income recorded." },
          { title: "Expenses", data: spending, bar: "bg-chart-1", shareOf: "spending", empty: "No spending recorded." },
        ].map((side) => (
          <Card key={side.title}>
            <CardHeader>
              <CardTitle>{side.title}</CardTitle>
              <CardAction className="text-sm leading-5 text-muted-foreground tabular-nums">
                {format.money(side.data.total, base)}
              </CardAction>
            </CardHeader>
            <CardContent>
              {side.data.items.some((item) => item.units !== 0n) ? (
                <CategoryBars
                  items={named(side.data.items)}
                  currency={base}
                  barClassName={side.bar}
                  shareOf={side.shareOf}
                  hrefFor={hrefFor}
                />
              ) : (
                <p className="text-sm text-muted-foreground">{side.empty}</p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </AppPage>
  );
}
