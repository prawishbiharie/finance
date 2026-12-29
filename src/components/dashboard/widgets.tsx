import { Map as MapIcon, Target } from "lucide-react";
import Link from "next/link";
import { use } from "react";

import { AccountBalance } from "@/components/accounts/account-balance";
import { AccountIcon } from "@/components/accounts/account-icon";
import { CardLink } from "@/components/card-link";
import { BarChart } from "@/components/charts/bar-chart";
import { LineChart } from "@/components/charts/line-chart";
import { GettingStarted } from "@/components/dashboard/getting-started";
import { SpendingCard } from "@/components/dashboard/spending-card";
import { ShareMeter, SummaryFigure, SummaryItem, SummaryList } from "@/components/dashboard/summary-rows";
import { KeyFigure } from "@/components/key-figure";
import { MeterBar } from "@/components/meter-bar";
import { MissingRates } from "@/components/missing-rates";
import { Money } from "@/components/money";
import { NoticeList } from "@/components/notifications/notice-list";
import { ConverterButton } from "@/components/rates/converter";
import { UpcomingRow } from "@/components/recurring/upcoming-list";
import { RowLink } from "@/components/row-link";
import { StatTile } from "@/components/stat-tile";
import { EntryList } from "@/components/transactions/entry-list";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { accountKinds } from "@/lib/accounts";
import { balanceMetrics, GRID_GAP, metrics, periodOf, periods, ROW_HEIGHT, type Period, type WidgetItem, type WidgetTypeId } from "@/lib/dashboard";
import { addDays, addMonths, formatMonth, formatShortMonth, monthRange, monthStart, type IsoDate } from "@/lib/dates";
import { forecast, safeToSpend } from "@/lib/forecast";
import type { Format } from "@/lib/format";
import type { setupSteps, SetupStepKey } from "@/lib/getting-started";
import { goalTotals } from "@/lib/goals";
import { fromUnits, toUnits } from "@/lib/money";
import { monthPassed, spendingTone } from "@/lib/pace";
import { percentOf } from "@/lib/percent";
import { rateSummary } from "@/lib/rate-view";
import { sampleDays } from "@/lib/ranges";
import { frequencies, perYear } from "@/lib/recurring";
import { getCurrentSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { cashKinds, cashOutlook } from "@/server/cash";
import { getFormat } from "@/server/format";
import { everydayRate, everydaySpending, recordedPrices } from "@/server/insights";
import { loadNotices } from "@/server/notifications";
import {
  accountOptions,
  balancesAt,
  breakdownInBase,
  budgetMonth,
  dailySpending,
  firstEntryDate,
  flows,
  listEntries,
  listGoals,
  listRecurring,
  monthlyAmount,
  monthlyFlows,
  netWorth,
  netWorthHistory,
  rateHistory,
  ratesOn,
  summarizeUpcoming,
  toBase,
  unitsInBase,
  worthInBase,
  sumInBase,
  upcoming,
  type AccountWithBalance,
  type Rates,
} from "@/server/queries";
import { storageEnabled } from "@/server/s3";

export type WidgetContext = {
  workspaceId: string;
  base: string;
  today: IsoDate;
  rates: Rates;
  /** The accounts that hold or owe money. */
  accounts: AccountWithBalance[];
  /** Unpaid invoices and bills: part of net worth, but not accounts to pick from. */
  owed: AccountWithBalance[];
  setup: { steps: typeof setupSteps; done: Record<SetupStepKey, boolean>; name: string };
};

type Props = { item: WidgetItem; context: WidgetContext };

/** The accounts a widget is narrowed to; none (or only deleted ones) means all of them. */
function chosen({ item, context }: Props) {
  const ids = new Set(item.settings.accounts);
  const list = context.accounts.filter((a) => ids.has(a.id));
  return list.length > 0
    ? { list, ids: list.map((a) => a.id), label: list.length === 1 ? list[0].name : `${list.length} accounts` }
    : { list: context.accounts, ids: undefined, label: undefined };
}

/** The first and last day of a period that looks back from today. */
function dates(period: Period, today: IsoDate): { from: IsoDate; to: IsoDate } {
  if (period === "thisMonth") return { from: monthStart(today), to: monthRange(today).end };
  if (period === "lastMonth") {
    const month = monthRange(addMonths(monthStart(today), -1));
    return { from: month.start, to: month.end };
  }
  // To the end of the month or year, as Reports and Cash flow count: a bill may be dated ahead.
  if (period === "ytd") return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
  const months = period === "3m" ? 3 : period === "6m" ? 6 : 12;
  return { from: addMonths(monthStart(today), 1 - months), to: monthRange(today).end };
}

const describe = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" · ");

/** A chart's height in a widget this tall, after the space its heading and legend take. */
const chartHeight = (item: WidgetItem, taken: number) => Math.max(96, item.h * (ROW_HEIGHT + GRID_GAP) - GRID_GAP - taken);

function Frame({
  title,
  description,
  link,
  children,
}: {
  title: string;
  description?: string;
  link?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {link && (
          <CardAction>
            <CardLink href={link.href}>{link.label}</CardLink>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

const Nothing = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

/** "Up SRD 120.00 (4%) on last month", green when that is good news. */
function Change({ now, before, base, than, lessIsGood = false }: { now: bigint; before: bigint; base: string; than: string; lessIsGood?: boolean }) {
  const format = use(getFormat());
  const change = now - before;
  if (change === 0n) return <span className="block">The same as {than}</span>;
  const size = change < 0n ? -change : change;
  const percent = percentOf(size, before < 0n ? -before : before);
  return (
    <span className="block">
      <span className={cn("font-medium", change < 0n === lessIsGood && "text-success")}>
        {change < 0n ? "Down" : "Up"} {format.money(size, base)}
        {percent !== null && ` (${format.percent(percent)})`}
      </span>{" "}
      on {than}
    </span>
  );
}

const before: Partial<Record<Period, string>> = {
  thisMonth: "last month by now",
  lastMonth: "the month before",
  "3m": "the 3 months before",
  "6m": "the 6 months before",
  "12m": "the year before",
  ytd: "last year by now",
};

/** The same stretch one period earlier, to compare with. */
function earlier(period: Period, today: IsoDate): { from: IsoDate; to: IsoDate } {
  const { from, to } = dates(period, today);
  if (period === "lastMonth") {
    const month = monthRange(addMonths(from, -1));
    return { from: month.start, to: month.end };
  }
  const months = period === "thisMonth" ? 1 : period === "3m" ? 3 : period === "6m" ? 6 : 12;
  return { from: addMonths(from, -months), to: addMonths(to > today ? today : to, -months) };
}

/** `range` up to today, which is what a period still running is compared by. */
const soFar = ({ from, to }: { from: IsoDate; to: IsoDate }, today: IsoDate) => ({ from, to: to > today ? today : to });

/** Says how much of a figure is dated after today, which a comparison with an earlier period leaves out. */
const aheadNote = (units: bigint, base: string, format: Format) => (units === 0n ? undefined : `${format.money(units < 0n ? -units : units, base)} of it dated ahead`);

/** What net worth adds up: the accounts chosen, or with none chosen, every account and what is still unpaid. */
function worthOf(props: Props) {
  const picked = chosen(props);
  return picked.ids ? picked.list : [...picked.list, ...props.context.owed];
}

async function Figure(props: Props) {
  const { item, context } = props;
  const { workspaceId, base, today, rates } = context;
  const format = await getFormat();
  const metric = item.settings.metric ?? "netWorth";
  const accounts = chosen(props);
  let units: bigint;
  /** What is compared with `prior`: the figure itself, or as far as it has got by today. */
  let current: bigint;
  let prior: bigint;
  let missing: string[];
  let note: string;
  let than: string;
  if (balanceMetrics.includes(metric)) {
    const list = metric === "cash" ? accounts.list.filter((a) => cashKinds.includes(a.kind)) : worthOf(props);
    ({ total: units, missing } = worthInBase(list, base, rates));
    current = units;
    const day = addMonths(today, -1);
    const [balances, then] = await Promise.all([balancesAt(workspaceId, day, list), ratesOn(workspaceId, base, day)]);
    prior = worthInBase(list.map((a) => ({ ...a, balances: balances.get(a.id) ?? new Map() })), base, then).total;
    note = accounts.label ?? (metric === "cash" ? "In bank accounts, prepaid cards and cash" : "Assets minus debts");
    than = "a month ago";
  } else {
    const period = periodOf(item)!;
    const measure = async ({ from, to }: { from: IsoDate; to: IsoDate }) => {
      const { income, expenses } = await flows(workspaceId, from, to, accounts.ids);
      const earned = toBase(income, base, rates);
      const spent = toBase(expenses, base, rates);
      return {
        value: metric === "income" ? earned.total : metric === "spending" ? spent.total : earned.total - spent.total,
        missing: [...earned.missing, ...spent.missing],
      };
    };
    const range = dates(period, today);
    const [now, reached, then] = await Promise.all([measure(range), measure(soFar(range, today)), measure(earlier(period, today))]);
    units = now.value;
    current = reached.value;
    prior = then.value;
    missing = now.missing;
    note = describe(periods[period], accounts.label, aheadNote(units - current, base, format));
    than = before[period]!;
  }
  const net = metric === "left";
  return (
    <StatTile
      label={metrics[metric]}
      value={<Money value={units} currency={base} tone={net ? "net" : "balance"} sign={net ? "exceptZero" : undefined} />}
      note={
        <>
          {missing.length > 0 ? `${note} · without ${[...new Set(missing)].join(", ")}` : note}
          <Change now={current} before={prior} base={base} than={than} lessIsGood={metric === "spending"} />
        </>
      }
      href={balanceMetrics.includes(metric) ? "/accounts" : "/cash-flow"}
    />
  );
}

function Accounts(props: Props) {
  const format = use(getFormat());
  const { base, rates } = props.context;
  const accounts = chosen(props);
  const worth = netWorth(worthOf(props));
  const total = worthInBase(worthOf(props), base, rates);
  const unpaid = (accounts.ids ? [] : props.context.owed).filter((a) => a.balances.size > 0);
  return (
    <Card>
      <CardHeader>
        <KeyFigure
          heading
          label={accounts.label ?? "Net worth"}
          value={format.money(total.total, base)}
          note={worth.size > 1 ? `${worth.size} currencies in ${base}` : "Assets minus debts"}
        />
        <CardAction>
          <CardLink href="/accounts">Accounts</CardLink>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {accounts.list.map((account) => (
            <li key={account.id}>
              <RowLink href={`/accounts/${account.id}`} className="-mx-2 flex items-center gap-3 px-2 py-2.5">
                <AccountIcon kind={account.kind} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{account.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{accountKinds[account.kind].label}{account.archivedAt && " · Archived"}</span>
                </span>
                <AccountBalance account={account} base={base} rates={rates} />
              </RowLink>
            </li>
          ))}
          {unpaid.map((account) => (
            <li key={account.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="font-medium">{account.kind === "payable" ? "Unpaid bills" : "Unpaid invoices"}</span>
              <Money value={worthInBase([account], base, rates).total} currency={base} tone="balance" />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

async function NetWorthTrend(props: Props) {
  const format = await getFormat();
  const { item, context } = props;
  const { workspaceId, base, today, rates } = context;
  const accounts = chosen(props);
  const period = periodOf(item)!;
  let { from } = dates(period, today);
  // Nothing to draw before the first transaction.
  const first = await firstEntryDate(workspaceId);
  if (first && first > from && first < today) from = first;
  const days = sampleDays(from, today);
  const history = await netWorthHistory(workspaceId, days, undefined, accounts.ids);
  const points = history.map((amounts) => toBase(amounts, base, rates));
  const values = points.map((p) => p.total);
  const count = Math.min(4, days.length);
  const ticks = Array.from({ length: count }, (_, i) => {
    const index = count <= 1 ? 0 : Math.round((i / (count - 1)) * (days.length - 1));
    return { index, label: period === "3m" || days.length < 100 ? format.shortDate(days[index]) : formatShortMonth(days[index]) };
  });
  const change = (values.at(-1) ?? 0n) - (values[0] ?? 0n);
  return (
    <Card>
      <CardHeader>
        <KeyFigure
          heading
          label={accounts.label ? `Balance · ${accounts.label}` : "Net worth over time"}
          value={format.money(values.at(-1) ?? 0n, base)}
          note={`${change < 0n ? "Down" : "Up"} ${format.money(change < 0n ? -change : change, base)} · ${periods[period].toLowerCase()}`}
        />
        <CardAction>
          <CardLink href="/accounts">Accounts</CardLink>
        </CardAction>
      </CardHeader>
      <CardContent>
        <LineChart
          label={`Net worth, ${periods[period].toLowerCase()}, in ${base}`}
          titles={days.map(format.date)}
          ticks={ticks}
          currency={base}
          height={chartHeight(item, 190)}
          series={[{ label: "Net worth", tone: "primary", values: values.map((v) => Number(fromUnits(v))), formatted: values.map((v) => format.money(v, base)) }]}
        />
        <MissingRates variant="note" lead="The chart leaves out" currencies={[...new Set(points.flatMap((p) => p.missing))]} base={base} className="mt-3" />
      </CardContent>
    </Card>
  );
}

async function Spending(props: Props) {
  const { workspaceId, base, today, rates } = props.context;
  const accounts = chosen(props);
  const daily = await dailySpending(workspaceId, addMonths(monthStart(today), -1), today, accounts.ids);
  return <SpendingCard daily={daily} today={today} currency={base} rates={rates} note={accounts.label} height={chartHeight(props.item, 200)} />;
}

async function CashFlow(props: Props) {
  const format = await getFormat();
  const { item, context } = props;
  const { workspaceId, base, today, rates } = context;
  const accounts = chosen(props);
  const period = periodOf(item)!;
  const { from, to } = dates(period, today);
  const months = (await monthlyFlows(workspaceId, from, to, accounts.ids)).filter((month) => month.month <= today);
  const data = months.map((month) => {
    const income = toBase(month.income, base, rates).total;
    const spent = toBase(month.expenses, base, rates).total;
    return {
      key: month.month,
      label: formatShortMonth(month.month),
      title: formatMonth(month.month),
      values: [Number(fromUnits(income)), Number(fromUnits(spent))],
      formatted: [format.money(income, base), format.money(spent, base)],
      href: `/cash-flow?month=${month.month.slice(0, 7)}`,
    };
  });
  return (
    <Frame title="Cash flow" description={describe(periods[period], accounts.label)} link={{ href: "/cash-flow", label: "Cash flow" }}>
      <BarChart
        label={`Income and spending per month in ${base}`}
        currency={base}
        data={data}
        series={[
          { label: "Income", className: "bg-chart-2" },
          { label: "Spending", className: "bg-chart-1" },
        ]}
        height={chartHeight(item, 180)}
        tableHeading="Month"
      />
    </Frame>
  );
}

/** Spending per category over a period, largest first, as many rows as fit. */
async function Categories(props: Props) {
  const format = await getFormat();
  const { item, context } = props;
  const { workspaceId, base, today, rates } = context;
  const accounts = chosen(props);
  const period = periodOf(item)!;
  const { from, to } = dates(period, today);
  const { items, total, missing } = await breakdownInBase(workspaceId, { from, to, type: "expense", by: "category", accountIds: accounts.ids }, base, rates);
  // With more refunded than spent on it a category is below zero: listed, so the rows add up to the total.
  const spent = items.filter((i) => i.units !== 0n);
  // Shares are of what was spent, before such refunds.
  const whole = spent.reduce((sum, i) => (i.units > 0n ? sum + i.units : sum), 0n);
  const share = (units: bigint) =>
    units > 0n
      ? { bar: <ShareMeter percent={percentOf(units, whole) ?? 0} />, detail: `${format.percent(percentOf(units, whole) ?? 0)} of spending` }
      : { detail: "More refunded than spent" };
  const rows = Math.max(3, Math.floor((item.h * (ROW_HEIGHT + GRID_GAP) - 170) / 62));
  const shown = spent.length > rows ? spent.slice(0, rows - 1) : spent;
  const rest = spent.slice(shown.length).reduce((sum, i) => sum + i.units, 0n);
  const report = `/reports?range=custom&from=${from}&to=${to}`;
  return (
    <Frame
      title="Spending by category"
      description={describe(periods[period], accounts.label)}
      link={{ href: report, label: "Reports" }}
    >
      {spent.length === 0 ? (
        <Nothing>No spending in this period.</Nothing>
      ) : (
        <>
          <SummaryFigure value={format.money(total, base)} note="Spent" />
          <SummaryList>
            {shown.map((row) => (
              <SummaryItem
                key={row.id}
                icon={row.icon ?? "🧾"}
                name={row.name}
                amount={format.money(row.units, base)}
                {...share(row.units)}
                href={row.accountId ? `/transactions?account=${row.accountId}&from=${from}&to=${to}` : report}
              />
            ))}
            {shown.length < spent.length && (
              <SummaryItem
                icon="➕"
                name={`${spent.length - shown.length} more`}
                amount={format.money(rest, base)}
                {...share(rest)}
                href={report}
              />
            )}
          </SummaryList>
        </>
      )}
      <MissingRates variant="note" lead="Left out" currencies={missing} base={base} />
    </Frame>
  );
}

async function Budget({ item, context }: Props) {
  const format = await getFormat();
  const { workspaceId, base, today, rates } = context;
  const { from, to } = dates(periodOf(item)!, today);
  const { lines } = await budgetMonth(workspaceId, from, base, rates);
  const budgeted = lines.filter((line) => line.type === "expense" && line.budget !== null);
  const total = budgeted.reduce((sum, line) => sum + line.budget!, 0n);
  // Everything spent, budgeted for or not: it is gone from the budget either way.
  const spent = lines.reduce((sum, line) => (line.type === "expense" ? sum + line.actual : sum), 0n);
  const rows = Math.max(3, Math.floor((item.h * (ROW_HEIGHT + GRID_GAP) - 170) / 62));
  const watch = budgeted
    .map((line) => ({ ...line, ratio: Number((line.actual * 1000n) / line.budget!) / 10 }))
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, rows);
  return (
    <Frame title="Budget" description={formatMonth(from)} link={{ href: "/budget", label: "Budget" }}>
      {budgeted.length === 0 ? (
        <EmptyState
          icon={<MapIcon className="size-5" />}
          title="You don’t have a budget yet"
          description="Plan what you want to spend per category and see how you are doing."
          action={<Button render={<Link href="/budget" />}>Create my budget</Button>}
          className="border-0 py-4"
        />
      ) : (
        <>
          <SummaryFigure
            value={format.money(spent > total ? spent - total : total - spent, base)}
            note={`${spent > total ? "Over a budget of" : "Left of"} ${format.money(total, base)}`}
            alert={spent > total}
          />
          <SummaryList>
            {watch.map((line) => (
              <SummaryItem
                key={line.categoryId}
                icon={line.icon}
                name={line.name}
                amount={format.money(line.actual, base)}
                detail={`of ${format.money(line.budget!, base)}`}
                bar={<MeterBar size="sm" value={line.actual} max={line.budget} label={`${line.name} budget`} tone={spendingTone(line.actual, line.budget, monthPassed(from, today))} />}
                href={`/transactions?account=${line.categoryId}&from=${from}&to=${to}`}
              />
            ))}
          </SummaryList>
        </>
      )}
    </Frame>
  );
}

async function Transactions(props: Props) {
  const { item, context } = props;
  const accounts = chosen(props);
  const period = periodOf(item)!;
  const range = period === "latest" ? {} : dates(period, context.today);
  const { entries } = await listEntries(context.workspaceId, { ...range, accountIds: accounts.ids }, { day: context.today, pageSize: 30 });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Transactions</CardTitle>
        <CardDescription>{describe(periods[period], accounts.label)}</CardDescription>
        <CardAction>
          <CardLink href="/transactions">All transactions</CardLink>
        </CardAction>
      </CardHeader>
      <CardContent className="px-2 sm:px-3">
        {entries.length > 0 ? <EntryList entries={entries} showDate={false} /> : <Nothing>No transactions in this period.</Nothing>}
      </CardContent>
    </Card>
  );
}

async function Upcoming({ item, context }: Props) {
  const { workspaceId, base, today, rates } = context;
  const period = periodOf(item)!;
  const until = addDays(today, Number.parseInt(period, 10));
  const [due, options] = await Promise.all([upcoming(workspaceId, today, until), accountOptions(workspaceId)]);
  // What is already late is under Needs attention; this looks forward.
  const next = due.filter((row) => row.date !== null && row.date >= today && row.date <= until);
  const summary = summarizeUpcoming(next, base, rates);
  return (
    <Frame title="Coming up" description={periods[period]} link={{ href: "/upcoming", label: "Upcoming" }}>
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            ["To pay", summary.toPay.total],
            ["To receive", summary.toReceive.total],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-lg border border-border bg-canvas p-3">
            <span className="block text-xs text-muted-foreground">{label}</span>
            <Money value={value} currency={base} className="text-sm font-medium" />
          </div>
        ))}
      </div>
      {next.length > 0 ? (
        <ul className="divide-y divide-border">
          {next.map((row) => (
            <UpcomingRow key={row.key} item={row} compact accounts={options} today={today} storageEnabled={storageEnabled} />
          ))}
        </ul>
      ) : (
        <Nothing>Nothing due in this period.</Nothing>
      )}
    </Frame>
  );
}

async function Goals({ context }: Props) {
  const format = await getFormat();
  const { workspaceId, base, today, rates } = context;
  const goals = await listGoals(workspaceId, today);
  const { saved, targets } = goalTotals(goals);
  const savedTotal = toBase(saved, base, rates);
  const targetTotal = toBase(targets, base, rates);
  return (
    <Frame title="Goals" link={{ href: "/goals", label: "All" }}>
      {goals.length === 0 ? (
        <Nothing>No goals yet. Set one to follow what you are saving towards.</Nothing>
      ) : (
        <>
          {savedTotal.missing.length + targetTotal.missing.length === 0 && (
            <SummaryFigure value={format.money(savedTotal.total, base)} note={`Saved towards ${format.money(targetTotal.total, base)}`} />
          )}
          <SummaryList>
            {goals.map((goal) => (
              <SummaryItem
                key={goal.id}
                icon={<Target className="size-4 text-muted-foreground" />}
                name={goal.name}
                amount={format.money(goal.saved, goal.currency)}
                detail={`of ${format.money(goal.target, goal.currency)}`}
                bar={<MeterBar size="sm" value={goal.saved} max={goal.target} label={`${goal.name} progress`} tone={goal.reached ? "reached" : "good"} />}
                href={`/goals/${goal.id}`}
              />
            ))}
          </SummaryList>
        </>
      )}
    </Frame>
  );
}

/** The cash widgets' outlook, narrowed to the accounts chosen for the widget. */
async function outlook(props: Props, until: IsoDate) {
  const { workspaceId, base, today, rates, accounts } = props.context;
  const picked = chosen(props);
  return { ...(await cashOutlook({ workspaceId, accounts, chosen: picked.list, base, today, until, rates })), label: picked.label };
}

async function CashForecast(props: Props) {
  const format = await getFormat();
  const { item, context } = props;
  const { workspaceId, base, today, rates } = context;
  const period = periodOf(item)!;
  const length = Number.parseInt(period, 10);
  const { list, label, due, events, undated, late, cash, missing } = await outlook(props, addDays(today, length));
  let perDay = 0n;
  if (item.settings.everyday !== false) {
    const names = due.flatMap((row) => (row.recurring ? [row.name] : []));
    const { totals, days } = await everydaySpending(workspaceId, today, names);
    const everyday = toBase(totals, base, rates);
    perDay = everydayRate(everyday.total, days, base);
    everyday.missing.forEach((code) => missing.add(code));
  }
  const starts = new Map(list.map((a) => [a.id, toBase(a.balances, base, rates).total]));
  const result = forecast({ today, length, start: cash, events, perDay, accounts: starts });
  const end = result.balances.at(-1)!;
  const short = result.shortfalls[0];
  const names = new Map(list.map((a) => [a.id, a.name]));
  const ticks = [0, 1, 2, 3].map((i) => {
    const index = Math.round((i / 3) * length);
    return { index, label: format.shortDate(result.days[index]) };
  });
  return (
    <Card>
      <CardHeader>
        <KeyFigure
          heading
          label={describe(`Cash on ${format.shortDate(result.days.at(-1)!)}`, label)}
          value={<Money value={end} currency={base} tone="balance" />}
          note={
            <>
              Lowest {format.money(result.lowest.units, base)} on {format.shortDate(result.lowest.date)}
              {perDay > 0n && ` · includes ${format.money(perDay, base)} a day of everyday spending`}
              {short && (
                <span className="block font-medium text-destructive">
                  {names.get(short.accountId)}{" "}
                  {starts.get(short.accountId)! < 0n
                    ? "is below zero"
                    : `drops below zero ${short.date === today ? "today" : `on ${format.shortDate(short.date)}`}`}
                </span>
              )}
            </>
          }
        />
        <CardAction>
          <CardLink href="/upcoming">Upcoming</CardLink>
        </CardAction>
      </CardHeader>
      <CardContent>
        <LineChart
          label={`Expected cash for the next ${length} days, in ${base}`}
          titles={result.days.map(format.shortDate)}
          ticks={ticks}
          currency={base}
          height={chartHeight(item, 228)}
          series={[{ label: "Expected cash", tone: "primary", values: result.balances.map((v) => Number(fromUnits(v))), formatted: result.balances.map((v) => format.money(v, base)) }]}
        />
        {undated > 0 && <p className="mt-3 text-xs text-muted-foreground">{undated} without a due date left out.</p>}
        {late > 0 && <p className="mt-3 text-xs text-muted-foreground">{late} overdue income not counted until it arrives.</p>}
        <MissingRates variant="note" lead="Left out" currencies={[...missing]} base={base} className="mt-3" />
      </CardContent>
    </Card>
  );
}

async function SafeToSpend(props: Props) {
  const format = await getFormat();
  const { workspaceId, base, today, rates } = props.context;
  const { list, label, events, cash, missing } = await outlook(props, addDays(today, 62));
  // Money next comes in with the first recurring income ahead; without one, count to month end.
  const income = events.filter((e) => e.units > 0n && e.recurring && e.date > today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const until = income?.date ?? addDays(monthRange(today).end, 1);

  // What goals have put by and is still in cash: not what sits in savings or investments.
  const counted = new Set(list.map((a) => a.id));
  const goals = (await listGoals(workspaceId, today)).filter((g) => !g.accountId || counted.has(g.accountId));
  const reserved = toBase(goalTotals(goals).saved, base, rates);
  const cards = worthInBase(props.context.accounts.filter((a) => a.kind === "card"), base, rates);
  [...reserved.missing, ...cards.missing].forEach((code) => missing.add(code));
  const owed = cards.total < 0n ? -cards.total : 0n;

  const result = safeToSpend({ today, until, cash, events, goals: reserved.total, cards: owed });
  const lines = [
    [describe(`Cash in ${list.length} ${list.length === 1 ? "account" : "accounts"}`, label), cash],
    ["Due before then", -result.due],
    ["Put by for goals", -reserved.total],
    ["Owed on cards", -owed],
  ] as const;
  return (
    <Card>
      <CardHeader>
        <KeyFigure
          heading
          size="lg"
          label="Safe to spend"
          value={<Money value={result.safe} currency={base} tone="balance" />}
          note={
            <>
              {result.safe > 0n ? `About ${format.money(result.perDay, base)} a day` : "Nothing is free right now"}
              {income ? ` until ${income.name} on ${format.shortDate(income.date)}` : " until the end of the month"}
            </>
          }
        />
      </CardHeader>
      <CardContent>
        <dl className="divide-y divide-border text-sm">
          {lines.map(([name, units]) => (
            <div key={name} className="flex justify-between gap-3 py-2">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="whitespace-nowrap">
                <Money value={units} currency={base} />
              </dd>
            </div>
          ))}
        </dl>
        <MissingRates variant="note" lead="Left out" currencies={[...missing]} base={base} className="mt-3" />
      </CardContent>
    </Card>
  );
}

/** What needs doing now; the rest is on the Notifications page and in the other widgets. */
async function Attention({ context }: Props) {
  const { workspaceId, today } = context;
  const [session, format] = await Promise.all([getCurrentSession(), getFormat()]);
  const { shown } = await loadNotices(workspaceId, session!.user.id, today, format);
  const notices = shown.filter((n) => n.group === "now");
  const count = notices.length;
  return (
    <Frame
      title="Needs attention"
      description={count === 0 ? undefined : `${count} ${count === 1 ? "thing" : "things"}`}
      link={{ href: "/notifications", label: "All" }}
    >
      {count === 0 ? (
        <Nothing>Nothing needs you right now.</Nothing>
      ) : (
        <NoticeList notices={notices} compact />
      )}
    </Frame>
  );
}

async function Review({ item, context }: Props) {
  const format = await getFormat();
  const { workspaceId, base, today, rates } = context;
  const period = periodOf(item)!;
  const range = dates(period, today);
  const previous = earlier(period, today);
  const sofar = soFar(range, today);
  const [now, reached, then] = await Promise.all([
    flows(workspaceId, range.from, range.to),
    flows(workspaceId, sofar.from, sofar.to),
    flows(workspaceId, previous.from, previous.to),
  ]);
  const income = toBase(now.income, base, rates).total;
  const spent = toBase(now.expenses, base, rates).total;
  const missing = [...toBase(now.income, base, rates).missing, ...toBase(now.expenses, base, rates).missing];

  // How each spending category moved against the period before.
  const changes = new Map<string, { id: string; name: string; units: bigint }>();
  for (const [list, sign] of [[reached.categories, 1n], [then.categories, -1n]] as const) {
    for (const c of list) {
      const value = c.type === "expense" ? unitsInBase(c.units, c.currency, base, rates) : undefined;
      if (value === undefined) continue;
      const row = changes.get(c.accountId) ?? { id: c.accountId, name: c.name, units: 0n };
      row.units += value * sign;
      changes.set(c.accountId, row);
    }
  }
  const size = (v: bigint) => (v < 0n ? -v : v);
  const biggest = [...changes.values()]
    .filter((row) => row.units !== 0n)
    .sort((a, b) => (size(b.units) > size(a.units) ? 1 : -1))
    .slice(0, 3);
  const kept = percentOf(income - spent, income);
  const [incomeNow, spentNow] = [toBase(reached.income, base, rates).total, toBase(reached.expenses, base, rates).total];
  const ahead = (units: bigint) => units !== 0n && <span className="block">{aheadNote(units, base, format)}</span>;
  return (
    <Frame title="Month in review" description={formatMonth(range.from)} link={{ href: `/cash-flow?month=${range.from.slice(0, 7)}`, label: "Cash flow" }}>
      <dl className="flex flex-col gap-3">
        <div>
          <dt className="text-sm text-muted-foreground">Income</dt>
          <dd className="text-xs text-muted-foreground">
            <Money value={income} currency={base} className="block text-lg font-semibold text-foreground" />
            {ahead(income - incomeNow)}
            <Change now={incomeNow} before={toBase(then.income, base, rates).total} base={base} than={before[period]!} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Spending</dt>
          <dd className="text-xs text-muted-foreground">
            <Money value={spent} currency={base} className="block text-lg font-semibold text-foreground" />
            {ahead(spent - spentNow)}
            <Change now={spentNow} before={toBase(then.expenses, base, rates).total} base={base} than={before[period]!} lessIsGood />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{income >= spent ? "Kept" : "Spent over income"}</dt>
          <dd className="text-lg font-semibold">
            {format.money(size(income - spent), base)}
            {income > spent && kept !== null && <span className="text-sm font-normal text-muted-foreground"> · {format.percent(kept)} of income</span>}
          </dd>
        </div>
      </dl>
      {biggest.length > 0 && (
        <div>
          <h4 className="text-sm font-medium">Biggest changes in spending</h4>
          <ul className="divide-y divide-border text-sm">
            {biggest.map((row) => (
              <li key={row.id}>
                <RowLink href={`/transactions?account=${row.id}&from=${range.from}&to=${range.to}`} className="-mx-2 flex justify-between gap-3 px-2 py-2">
                  <span className="truncate">{row.name}</span>
                  <span className={cn("tabular-nums", row.units < 0n && "text-success")}>
                    {row.units < 0n ? "−" : "+"}
                    {format.money(size(row.units), base)}
                  </span>
                </RowLink>
              </li>
            ))}
          </ul>
        </div>
      )}
      <MissingRates variant="note" lead="Left out" currencies={[...new Set(missing)]} base={base} />
    </Frame>
  );
}

async function Subscriptions({ context }: Props) {
  const format = await getFormat();
  const { workspaceId, base, rates } = context;
  const [series, prices] = await Promise.all([listRecurring(workspaceId), recordedPrices(workspaceId)]);
  const missing = new Set<string>();
  const rows = series
    .filter((row) => row.type === "expense" && !row.ended)
    .flatMap((row) => {
      const units = toUnits(row.amount);
      // As the Recurring page counts it, so both come to the same total.
      const monthly = unitsInBase(monthlyAmount(row).get(row.currency)!, row.currency, base, rates);
      const yearly = unitsInBase(perYear(units, row.frequency), row.currency, base, rates);
      if (monthly === undefined || yearly === undefined) {
        missing.add(row.currency);
        return [];
      }
      // Gone up: the price now, or the last one paid, is above what was paid before it.
      const paid = [{ currency: row.currency, units }, ...(prices.get(row.id) ?? [])].filter((p) => p.currency === row.currency);
      const was = paid.find((p) => p.units !== units)?.units;
      return [{ row, units, monthly, yearly, was: was !== undefined && was < units ? was : undefined }];
    })
    .sort((a, b) => (b.monthly > a.monthly ? 1 : -1));
  const monthly = rows.reduce((sum, r) => sum + r.monthly, 0n);
  const yearly = rows.reduce((sum, r) => sum + r.yearly, 0n);
  return (
    <Frame title="Subscriptions and bills" link={{ href: "/recurring", label: "Recurring" }}>
      {rows.length === 0 ? (
        <Nothing>No recurring costs yet.</Nothing>
      ) : (
        <>
          <SummaryFigure value={`${format.money(monthly, base)} a month`} note={`${format.money(yearly, base)} a year`} />
          <ul className="divide-y divide-border">
            {rows.map(({ row, units, monthly: each, yearly: year, was }) => (
              <li key={row.id}>
                <RowLink href="/recurring" className="-mx-2 flex items-center justify-between gap-3 px-2 py-2.5">
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{row.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {format.money(units, row.currency)} · {frequencies[row.frequency].adjective.toLowerCase()}
                    </span>
                    {was !== undefined && <span className="text-xs font-medium text-warning">Up from {format.money(was, row.currency)}</span>}
                  </span>
                  <span className="flex shrink-0 flex-col items-end text-sm">
                    <span className="font-medium">{format.money(each, base)}/mo</span>
                    <span className="text-xs text-muted-foreground">{format.money(year, base)}/yr</span>
                  </span>
                </RowLink>
              </li>
            ))}
          </ul>
        </>
      )}
      <MissingRates variant="note" lead="Left out" currencies={[...missing]} base={base} />
    </Frame>
  );
}

async function Currencies({ context }: Props) {
  const format = await getFormat();
  const { workspaceId, base, today, rates } = context;
  const accounts = [...context.accounts, ...context.owed];
  const start = monthStart(today);
  const [then, history] = await Promise.all([ratesOn(workspaceId, base, addDays(start, -1)), rateHistory(workspaceId, base)]);
  const rows = [...netWorth(accounts)].flatMap(([currency, units]) => {
    const parts = accounts.map((a) => new Map([[currency, netWorth([a]).get(currency) ?? 0n]]));
    const { total: value, missing } = sumInBase(parts, base, rates);
    if (units === 0n || missing.length > 0) return [];
    const before = sumInBase(parts, base, then);
    const was = before.missing.length > 0 ? undefined : before.total;
    return [{ currency, units, value, effect: currency === base || was === undefined ? 0n : value - was }];
  });
  const size = (v: bigint) => (v < 0n ? -v : v);
  rows.sort((a, b) => (size(b.value) > size(a.value) ? 1 : -1));
  const gross = rows.reduce((sum, r) => sum + size(r.value), 0n);
  const effect = rows.reduce((sum, r) => sum + r.effect, 0n);
  const quoted = new Map(
    rows.flatMap(({ currency }) => {
      const summary = currency === base ? undefined : rateSummary(history.get(currency) ?? [], today);
      return summary ? [[currency, summary] as const] : [];
    }),
  );
  const converter = [
    { code: base, sell: "1", buy: "1" },
    ...[...quoted].map(([code, summary]) => ({ code, sell: summary.rate, buy: summary.buyRate ?? summary.rate })),
  ];
  return (
    <Frame title="Currencies" description="What you own less what you owe, in each" link={{ href: "/exchange-rates", label: "Rates" }}>
      {rows.length === 0 ? (
        <Nothing>No balances yet.</Nothing>
      ) : (
        <>
          {rows.some((r) => r.currency !== base) && (
            <SummaryFigure
              value={`${effect < 0n ? "−" : "+"}${format.money(size(effect), base)}`}
              note={`From rate changes since ${format.shortDate(start)}, on what you hold now`}
              alert={effect < 0n}
            />
          )}
          <SummaryList>
            {rows.map((row) => (
              <SummaryItem
                key={row.currency}
                icon="💱"
                name={row.currency}
                amount={format.money(row.units, row.currency)}
                bar={<ShareMeter percent={percentOf(size(row.value), gross) ?? 0} />}
                detail={
                  row.currency === base
                    ? format.percent(percentOf(size(row.value), gross) ?? 0)
                    : describe(`≈ ${format.money(row.value, base)}`, quoted.has(row.currency) ? `1 ${row.currency} = ${format.rate(quoted.get(row.currency)!.rate)} ${base}` : undefined)
                }
                href={row.currency === base ? "/accounts" : `/exchange-rates/${row.currency}`}
              />
            ))}
          </SummaryList>
          {converter.length > 1 && (
            <div>
              <ConverterButton rates={converter} />
            </div>
          )}
        </>
      )}
    </Frame>
  );
}

const views: Record<WidgetTypeId, (props: Props) => React.ReactNode | Promise<React.ReactNode>> = {
  figure: Figure,
  accounts: Accounts,
  netWorthTrend: NetWorthTrend,
  spending: Spending,
  cashFlow: CashFlow,
  categories: Categories,
  budget: Budget,
  transactions: Transactions,
  upcoming: Upcoming,
  goals: Goals,
  forecast: CashForecast,
  safeToSpend: SafeToSpend,
  attention: Attention,
  review: Review,
  subscriptions: Subscriptions,
  currencies: Currencies,
  gettingStarted: ({ context }) => <GettingStarted {...context.setup} />,
};

export function Widget({ item, context }: Props) {
  const View = views[item.type] as React.ComponentType<Props>;
  return <View item={item} context={context} />;
}
