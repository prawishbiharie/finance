import { Landmark } from "lucide-react";

import { AccountBalance } from "@/components/accounts/account-balance";
import { AccountDialog } from "@/components/accounts/account-dialog";
import { AccountFilterButton } from "@/components/accounts/account-filters";
import { AccountGroup } from "@/components/accounts/account-group";
import { AccountIcon } from "@/components/accounts/account-icon";
import { AccountsSummary, type SummaryRow } from "@/components/accounts/accounts-summary";
import { LineChart } from "@/components/charts/line-chart";
import { Sparkline } from "@/components/charts/sparkline";
import { KeyFigure } from "@/components/key-figure";
import { AppPage } from "@/components/layout/app-page";
import { AsideLayout } from "@/components/layout/aside-layout";
import { MissingRates } from "@/components/missing-rates";
import { Delta, Money } from "@/components/money";
import { RowLink } from "@/components/row-link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { EditOnly } from "@/components/workspace";
import type { AccountKind } from "@/db/schema";
import { accountKinds } from "@/lib/accounts";
import { bankOptions, detailSummary } from "@/lib/account-details";
import { addDays, type IsoDate } from "@/lib/dates";
import type { Format } from "@/lib/format";
import { fromUnits } from "@/lib/money";
import { percentOf } from "@/lib/percent";
import { dayTicks, parseRange, rangeNote, rangeStart, sampleDays, type RangeKey } from "@/lib/ranges";
import { getFormat } from "@/server/format";
import {
  accountTrends,
  balancesAt,
  firstEntryDate,
  lastActivity,
  latestRates,
  listAccounts,
  netWorthHistory,
  ratesOn,
  requireFinance,
  sumInBase,
  toBase,
  usedCurrencies,
  type AccountWithBalance,
  type Amounts,
  type Rates,
} from "@/server/queries";

export const metadata = { title: "Accounts" };

/** What the chart can show. Liabilities are stored below zero and charted as what is owed. */
const views = {
  net: { title: "Net worth", option: "Net worth", types: ["asset", "liability"], sign: 1n, good: "up" },
  assets: { title: "Assets", option: "Assets", types: ["asset"], sign: 1n, good: "up" },
  liabilities: { title: "Liabilities", option: "Liabilities", types: ["liability"], sign: -1n, good: "down" },
} as const;

type ViewKey = keyof typeof views;

/** "Today", "Yesterday" or the date of an account's latest transaction. */
function activityLabel(day: IsoDate | undefined, today: IsoDate, format: Format) {
  if (!day) return "No activity";
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  return day.slice(0, 4) === today.slice(0, 4) ? format.shortDate(day) : format.date(day);
}

const groups: { title: string; kinds: AccountKind[] }[] = [
  { title: "Cash and bank", kinds: ["bank", "cash", "prepaid"] },
  { title: "Savings and investments", kinds: ["savings", "investment"] },
  { title: "Credit cards", kinds: ["card"] },
  { title: "Loans", kinds: ["loan"] },
];

/** Each account's displayed balance, to be converted one by one so the rows add up to the total. */
function balancesOf(accounts: AccountWithBalance[], balances?: Map<string, Amounts>) {
  return accounts.map((account) => balances?.get(account.id) ?? account.balances);
}

/**
 * The change of a displayed balance in the base currency, over the chosen period: more money in an
 * account is good news, more owed on a card or loan is not, and reads as a fall. Nothing when a
 * currency has no rate.
 */
function Change({
  now,
  then,
  liability,
  base,
  rates,
  thenRates,
  period,
}: {
  now: Amounts[];
  then: Amounts[];
  liability: boolean;
  base: string;
  rates: Rates;
  /** The rates at the start of the period, for `then`. */
  thenRates: Rates;
  period: string;
}) {
  const a = sumInBase(now, base, rates);
  const b = sumInBase(then, base, thenRates);
  if (a.missing.length || b.missing.length) return null;
  // Signed like the balances beside it, where a debt is a minus.
  const change = liability ? b.total - a.total : a.total - b.total;
  return (
    <span className="text-sm">
      <Delta value={change} currency={base} percent={percentOf(change, b.total < 0n ? -b.total : b.total)} arrow className="font-medium" />{" "}
      <span className="whitespace-nowrap text-muted-foreground">{period}</span>
    </span>
  );
}

function AccountRow({
  account,
  base,
  rates,
  activity,
  trend,
}: {
  account: AccountWithBalance;
  base: string;
  rates: Rates;
  activity: string;
  trend?: number[];
}) {
  return (
    <li>
      <RowLink href={`/accounts/${account.id}`} className="-mx-2 flex min-w-0 items-center gap-3 px-2 py-3">
        <AccountIcon kind={account.kind} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-medium">{account.name}</span>
            {account.archivedAt && <Badge variant="secondary">Archived</Badge>}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {/* "Payables · Payables" says nothing twice: the kind only when the name is different. */}
            {[accountKinds[account.kind].label === account.name ? null : accountKinds[account.kind].label, account.currency, detailSummary(account.details)]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        {trend && <Sparkline values={trend} className="hidden w-24 shrink-0 md:mr-6 md:block" />}
        <span className="flex shrink-0 justify-end sm:min-w-32">
          <AccountBalance account={account} base={base} rates={rates} note={activity} />
        </span>
      </RowLink>
    </li>
  );
}

export default async function AccountsPage({ searchParams }: PageProps<"/accounts">) {
  const format = await getFormat();
  const { workspaceId, settings, today } = await requireFinance();
  const base = settings.baseCurrency;
  const params = await searchParams;
  const showArchived = params.archived === "1";
  const range: RangeKey = parseRange(params.range, "1m");
  const view: ViewKey = typeof params.view === "string" && Object.hasOwn(views, params.view) ? (params.view as ViewKey) : "net";
  const shown = views[view];

  const [accounts, currencies, rates, first] = await Promise.all([
    listAccounts(workspaceId, { includeArchived: showArchived }),
    usedCurrencies(workspaceId, base),
    latestRates(workspaceId, base),
    firstEntryDate(workspaceId),
  ]);
  const start = rangeStart(range, today, first);
  const days = sampleDays(start, today);
  const [history, startBalances, trends, startRates, activity] = await Promise.all([
    netWorthHistory(workspaceId, days, [...shown.types]),
    balancesAt(workspaceId, start, accounts),
    accountTrends(
      workspaceId,
      days,
      accounts.filter((a) => accountKinds[a.kind].group === "money"),
    ),
    ratesOn(workspaceId, base, start),
    lastActivity(workspaceId, today),
  ]);

  const money = accounts.filter((a) => accountKinds[a.kind].group === "money");
  const system = accounts.filter((a) => accountKinds[a.kind].group === "system" && a.type !== "equity");
  const equity = accounts.filter((a) => a.type === "equity");

  // The chart: the chosen figure at each sampled day, at that day's rates (already converted).
  const points = history.map((amounts) => {
    const { total: units, missing: unknown } = toBase(amounts, base, rates);
    return { total: units * shown.sign, missing: unknown };
  });
  const missing = [...new Set(points.flatMap((p) => p.missing))];
  const firstValue = points[0]?.total ?? 0n;
  const lastValue = points.at(-1)?.total ?? 0n;
  const change = lastValue - firstValue;
  // Against the size of where it started, so going from -€1,000 to -€500 reads as +50%.
  const percent = percentOf(change, firstValue < 0n ? -firstValue : firstValue);

  // The summary: each group's balance in the base currency.
  const groupRow = (title: string, color: number, list: AccountWithBalance[]): SummaryRow | null => {
    if (list.length === 0) return null;
    const { total: units } = sumInBase(balancesOf(list), base, rates);
    return units === 0n ? null : { label: title, amount: fromUnits(units), color };
  };
  const assetRows = [
    groupRow("Cash and bank", 0, money.filter((a) => a.kind === "bank" || a.kind === "cash" || a.kind === "prepaid")),
    groupRow("Savings and investments", 2, money.filter((a) => a.kind === "savings" || a.kind === "investment")),
    groupRow("Owed to you", 6, system.filter((a) => a.kind === "receivable")),
  ].filter((row) => row !== null);
  const liabilityRows = [
    groupRow("Credit cards", 1, money.filter((a) => a.kind === "card")),
    groupRow("Loans", 3, money.filter((a) => a.kind === "loan")),
    groupRow("Bills to pay", 4, system.filter((a) => a.kind === "payable")),
  ].filter((row) => row !== null);

  const period = rangeNote(range);

  return (
    <AppPage
      title="Accounts"
      actions={
        <>
          <AccountFilterButton
            filters={{ view, range, archived: showArchived }}
            views={(Object.keys(views) as ViewKey[]).map((key) => ({ value: key, label: views[key].option }))}
          />
          <AccountDialog baseCurrency={base} currencies={currencies} banks={bankOptions(accounts)} />
        </>
      }
    >
      {money.length === 0 ? (
        <EmptyState
          icon={<Landmark className="size-5" />}
          title="No accounts yet"
          description={<EditOnly>Add your bank accounts, cards, savings and loans with today’s balance.</EditOnly>}
          action={<AccountDialog baseCurrency={base} currencies={currencies} banks={bankOptions(accounts)} />}
        />
      ) : (
        <>
          <Card>
            <CardHeader>
              <KeyFigure
                heading
                size="lg"
                label={shown.title}
                value={<Money value={lastValue} currency={base} tone="balance" />}
                note={
                  <>
                    <Delta value={change} currency={base} percent={percent} good={shown.good} arrow className="font-medium" />{" "}
                    {period}
                  </>
                }
              />
            </CardHeader>
            <CardContent>
              <LineChart
                label={`${shown.title} from ${format.date(days[0])} to ${format.date(today)}, in ${base}`}
                titles={days.map((day) => format.date(day))}
                ticks={dayTicks(days, format)}
                currency={base}
                series={[
                  {
                    label: shown.title,
                    tone: "primary",
                    values: points.map((p) => Number(fromUnits(p.total))),
                    formatted: points.map((p) => format.money(p.total, base)),
                  },
                ]}
              />
              <MissingRates variant="note" lead="The chart leaves out" currencies={missing} base={base} className="mt-3">
                Other currencies are converted at each day’s rate.
              </MissingRates>
            </CardContent>
          </Card>

          <AsideLayout
            label="Summary"
            asideFirst={false}
            aside={
              <AccountsSummary
                assets={assetRows}
                liabilities={liabilityRows}
                currency={base}
                missing={missing}
                exportHref={`/api/export/balances?date=${today}`}
              />
            }
          >
            {groups.map((group) => {
              const list = money.filter((a) => group.kinds.includes(a.kind));
              if (list.length === 0) return null;
              const liability = group.kinds.some((kind) => accountKinds[kind].type === "liability");
              const sum = sumInBase(balancesOf(list), base, rates);
              return (
                <AccountGroup
                  key={group.title}
                  title={group.title}
                  change={
                    <Change
                      now={balancesOf(list)}
                      then={balancesOf(list, startBalances)}
                      liability={liability}
                      base={base}
                      rates={rates}
                      thenRates={startRates}
                      period={period}
                    />
                  }
                  // One figure in the base currency; none when a currency has no rate to count it by.
                  total={sum.missing.length === 0 && <Money value={liability ? -sum.total : sum.total} currency={base} tone={liability ? "none" : "balance"} />}
                >
                  <ul className="divide-y divide-border">
                    {list.map((account) => (
                      <AccountRow
                        key={account.id}
                        account={account}
                        base={base}
                        rates={rates}
                        activity={activityLabel(activity.get(account.id), today, format)}
                        // A debt is a minus here, so its line falls as the debt grows.
                        trend={trends.get(account.id)?.map((units) => Number(liability ? -units : units))}
                      />
                    ))}
                  </ul>
                </AccountGroup>
              );
            })}

            {system.length + equity.length > 0 && (
              <AccountGroup title="Kept by the app">
                <ul className="divide-y divide-border">
                  {[...system, ...equity].map((account) => (
                    <AccountRow
                      key={account.id}
                      account={account}
                      base={base}
                      rates={rates}
                      activity={activityLabel(activity.get(account.id), today, format)}
                    />
                  ))}
                </ul>
              </AccountGroup>
            )}
          </AsideLayout>
        </>
      )}
    </AppPage>
  );
}
