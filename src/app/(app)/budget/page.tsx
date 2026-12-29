import { ChevronLeft, ChevronRight, Eye } from "lucide-react";
import Link from "next/link";
import { use } from "react";

import { BudgetInput } from "@/components/budget/budget-input";
import { BudgetSection } from "@/components/budget/budget-section";
import { CopyBudgetButton } from "@/components/budget/copy-budget-button";
import { Disclosure } from "@/components/disclosure";
import { AppPage } from "@/components/layout/app-page";
import { AsideLayout } from "@/components/layout/aside-layout";
import { MeterBar, ProgressRow, type MeterTone } from "@/components/meter-bar";
import { MissingRates } from "@/components/missing-rates";
import { Fit } from "@/components/fit";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { addMonths, formatMonth, monthParam, monthStart, parseMonthParam } from "@/lib/dates";
import type { Format } from "@/lib/format";
import { fromUnits } from "@/lib/money";
import { monthPassed, spendingTone, type MonthPassed } from "@/lib/pace";
import { cn } from "@/lib/utils";
import { getFormat } from "@/server/format";
import { budgetMonth, latestRates, requireFinance, type BudgetLine } from "@/server/queries";

export const metadata = { title: "Budget" };

function sum(lines: BudgetLine[], pick: (line: BudgetLine) => bigint | null) {
  return lines.reduce((total, line) => total + (pick(line) ?? 0n), 0n);
}

/** Green while on track; a spending budget turns amber when running ahead and red when over. */
function meterTone(type: "income" | "expense", actual: bigint, budget: bigint | null, passed: MonthPassed): MeterTone {
  return type === "expense" ? spendingTone(actual, budget, passed) : "good";
}

/** A plan per category for one month, next to what actually came in and went out. */
export default async function BudgetPage({ searchParams }: PageProps<"/budget">) {
  const params = await searchParams;
  const { workspaceId, settings, today } = await requireFinance();
  const base = settings.baseCurrency;
  const month = parseMonthParam(params.month) ?? monthStart(today);
  const rates = await latestRates(workspaceId, base);
  const passed = monthPassed(month, today);
  const { start, end, lines, missing } = await budgetMonth(workspaceId, month, base, rates);

  const expenses = lines.filter((l) => l.type === "expense");
  const income = lines.filter((l) => l.type === "income");
  const planned = { expenses: sum(expenses, (l) => l.budget), income: sum(income, (l) => l.budget) };
  const actual = { expenses: sum(expenses, (l) => l.actual), income: sum(income, (l) => l.actual) };
  const range = `from=${start}&to=${end}`;

  const sections = [
    { title: "Income", lines: income, actualLabel: "Earned", type: "income" as const },
    { title: "Expenses", lines: expenses, actualLabel: "Spent", type: "expense" as const },
  ];

  return (
    <AppPage
      title={formatMonth(month)}
      actions={
        <>
          <CopyBudgetButton month={start} />
          <Button
            variant="outline"
            size="icon"
            render={<Link href={`/budget?month=${monthParam(addMonths(month, -1))}`} aria-label="Previous month" />}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            render={<Link href={`/budget?month=${monthParam(addMonths(month, 1))}`} aria-label="Next month" />}
          >
            <ChevronRight className="size-4" />
          </Button>
          <Button variant="outline" render={<Link href="/budget" />}>
            Today
          </Button>
        </>
      }
    >
      <MissingRates currencies={missing} base={base} lead="Actuals leave out" />

      <AsideLayout
        label="Budget summary"
        aside={
          <BudgetSummary
            passed={passed}
            currency={base}
            planned={planned}
            actual={actual}
            income={income}
            expenses={expenses}
          />
        }
      >
        {sections.map((section) => {
          // Categories with no plan and nothing in them this month fold away, unless that is all of them.
          const active = section.lines.filter((l) => l.budget !== null || l.actual !== 0n);
          const idle = active.length > 0 ? section.lines.filter((l) => l.budget === null && l.actual === 0n) : [];
          const shown = active.length > 0 ? active : section.lines;
          const row = (line: BudgetLine) => (
            <BudgetRow
              key={`${start}:${line.categoryId}`}
              line={line}
              passed={passed}
              month={start}
              currency={base}
              actualLabel={section.actualLabel.toLowerCase()}
              href={`/transactions?account=${line.categoryId}&${range}`}
            />
          );
          return (
            <BudgetSection key={section.title} title={section.title} actualLabel={section.actualLabel}>
                <ul className="divide-y divide-border">{shown.map(row)}</ul>
                {idle.length > 0 && (
                  <Disclosure
                    className="border-t border-border"
                    summary={
                      <span className="flex items-center gap-2">
                        <Eye className="size-4" aria-hidden="true" /> Show {idle.length} unbudgeted
                      </span>
                    }
                    openSummary={`Hide ${idle.length} unbudgeted`}
                  >
                    <ul className="divide-y divide-border border-t border-border">{idle.map(row)}</ul>
                  </Disclosure>
                )}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 border-t border-border pt-3 text-sm font-medium sm:grid-cols-[minmax(0,1fr)_7rem_7rem_7rem]">
                  <span>Total {section.title.toLowerCase()}</span>
                  <Fit className="w-28 text-right">
                    <Money value={sum(section.lines, (l) => l.budget)} currency={base} />
                  </Fit>
                  <Fit className="hidden text-right sm:block">
                    <Money value={sum(section.lines, (l) => l.actual)} currency={base} />
                  </Fit>
                  <TotalRemaining
                    planned={sum(section.lines, (l) => l.budget)}
                    type={section.type}
                    remaining={sum(section.lines, (l) => l.budget) - sum(section.lines, (l) => l.actual)}
                    currency={base}
                  />
                </div>
            </BudgetSection>
          );
        })}
      </AsideLayout>
    </AppPage>
  );
}

/** A section's last column: more income than planned is "above plan", not a negative remainder. */
function TotalRemaining({ type, planned, remaining, currency }: { type: "income" | "expense"; planned: bigint; remaining: bigint; currency: string }) {
  const format = use(getFormat());
  // With nothing planned there is no plan to be above, over or short of.
  if (planned === 0n) return <span className="hidden text-right text-muted-foreground sm:block">—</span>;
  if (type === "income" && remaining < 0n) {
    return <span className="hidden min-w-0 text-right wrap-anywhere tabular-nums sm:block">{format.money(-remaining, currency)} above plan</span>;
  }
  return (
    <Fit className="hidden text-right sm:block">
      <Money value={remaining} currency={currency} tone={type === "expense" ? "balance" : "none"} />
    </Fit>
  );
}

/** "€120 left", "€30 over", "€500 to go", "Reached": what a budget still allows or still expects. */
function remainingLabel(type: "income" | "expense", budget: bigint | null, actual: bigint, currency: string, format: Format) {
  if (budget === null) return actual === 0n ? "—" : type === "expense" ? "Not budgeted" : "Not planned";
  const remaining = budget - actual;
  if (type === "expense") return remaining < 0n ? `${format.money(-remaining, currency)} over` : `${format.money(remaining, currency)} left`;
  return remaining > 0n ? `${format.money(remaining, currency)} to go` : "Reached";
}

function SummaryBlock({
  passed,
  title,
  type,
  budget,
  actual,
  currency,
}: {
  passed: MonthPassed;
  title: string;
  type: "income" | "expense";
  budget: bigint;
  actual: bigint;
  currency: string;
}) {
  const format = use(getFormat());
  const over = type === "expense" && actual > budget;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{title}</span>
        <span className={cn("text-xs tabular-nums", over ? "text-destructive" : "text-muted-foreground")}>
          {remainingLabel(type, budget === 0n ? null : budget, actual, currency, format)}
        </span>
      </div>
      <MeterBar
        value={actual}
        max={budget === 0n ? null : budget}
        label={`${title} against the plan`}
        valueText={budget === 0n ? "No plan" : undefined}
        tone={meterTone(type, actual, budget === 0n ? null : budget, passed)}
      />
      <p className="text-xs text-muted-foreground tabular-nums">
        <span className="text-foreground">{format.money(actual, currency)}</span> of {format.money(budget, currency)}{" "}
        {type === "expense" ? "budgeted" : "planned"}
      </p>
    </div>
  );
}

function CategoryBreakdown({ lines, currency, passed }: { lines: BudgetLine[]; currency: string; passed: MonthPassed }) {
  const listed = lines
    .filter((l) => l.budget !== null || l.actual !== 0n)
    .sort((a, b) => (b.actual > a.actual ? 1 : b.actual < a.actual ? -1 : a.name.localeCompare(b.name)));
  if (listed.length === 0) return <p className="text-muted-foreground">Nothing planned or recorded this month.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {listed.map((line) => (
        <li key={line.categoryId}>
          <ProgressRow
            name={`${line.icon} ${line.name}`}
            amount={line.actual}
            target={line.budget}
            currency={currency}
            tone={meterTone(line.type, line.actual, line.budget, passed)}
            noTarget={line.type === "expense" ? "No budget" : "No plan"}
            meterLabel={`${line.name} ${line.type === "expense" ? "budget" : "plan"}`}
          />
        </li>
      ))}
    </ul>
  );
}

/** The month at a glance: what is left to plan, and how income and spending track their plans. */
function BudgetSummary({
  passed,
  currency,
  planned,
  actual,
  income,
  expenses,
}: {
  passed: MonthPassed;
  currency: string;
  planned: { income: bigint; expenses: bigint };
  actual: { income: bigint; expenses: bigint };
  income: BudgetLine[];
  expenses: BudgetLine[];
}) {
  // With no income planned there is nothing to be left over or short, only what has been budgeted.
  const unplanned = planned.income === 0n;
  const leftToBudget = unplanned ? 0n : planned.income - planned.expenses;
  return (
    <Card>
      <div className="p-4 pb-0">
        <div
          className={cn(
            "flex flex-col items-center gap-0.5 rounded-lg px-4 py-4 text-center",
            leftToBudget < 0n ? "bg-destructive/10" : leftToBudget > 0n ? "bg-success/10" : "bg-muted",
          )}
        >
          <Fit className="w-full text-2xl font-semibold">
            <Money value={unplanned ? planned.expenses : leftToBudget} currency={currency} tone="balance" />
          </Fit>
          <h2 className="text-sm font-medium">{unplanned ? "Budgeted" : "Left to budget"}</h2>
          <p className="text-xs text-muted-foreground">
            {unplanned
              ? "Plan your income to see how much is left to budget."
              : leftToBudget < 0n
                ? "Your budgets are more than the income you planned."
                : leftToBudget === 0n
                  ? "All of your planned income has a budget."
                  : "Planned income not yet given to a budget."}
          </p>
        </div>
      </div>
      <CardContent className="pt-4">
        <Tabs defaultValue="summary">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTab value="summary">Summary</TabsTab>
            <TabsTab value="income">Income</TabsTab>
            <TabsTab value="expenses">Expenses</TabsTab>
          </TabsList>
          <TabsPanel value="summary" className="flex flex-col gap-5 pt-2">
            <SummaryBlock passed={passed} title="Income" type="income" budget={planned.income} actual={actual.income} currency={currency} />
            <SummaryBlock passed={passed} title="Expenses" type="expense" budget={planned.expenses} actual={actual.expenses} currency={currency} />
          </TabsPanel>
          <TabsPanel value="income" className="pt-2">
            <CategoryBreakdown passed={passed} lines={income} currency={currency} />
          </TabsPanel>
          <TabsPanel value="expenses" className="pt-2">
            <CategoryBreakdown passed={passed} lines={expenses} currency={currency} />
          </TabsPanel>
        </Tabs>
      </CardContent>
    </Card>
  );
}

function BudgetRow({
  passed,
  line,
  month,
  currency,
  actualLabel,
  href,
}: {
  passed: MonthPassed;
  line: BudgetLine;
  month: string;
  currency: string;
  actualLabel: string;
  href: string;
}) {
  const format = use(getFormat());
  const expense = line.type === "expense";
  const over = expense && line.budget !== null && line.actual > line.budget;
  const remainingText = remainingLabel(line.type, line.budget, line.actual, currency, format);

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_7rem]">
      <div className="flex min-w-0 flex-col gap-1.5">
        <Link href={href} className="truncate text-sm font-medium hover:underline">
          <span aria-hidden="true" className="mr-2">{line.icon}</span>
          {line.name}
          {line.archived && <span className="font-normal text-muted-foreground"> (archived)</span>}
        </Link>
        <MeterBar
          size="sm"
          value={line.actual}
          max={line.budget}
          label={`${line.name} budget`}
          valueText={line.budget === null ? "No budget" : undefined}
          tone={meterTone(line.type, line.actual, line.budget, passed)}
        />
      </div>
      <div className="justify-self-end">
        <BudgetInput
          // A new value (copied from last month) replaces what the field holds.
          key={`${month}:${line.budget}`}
          categoryId={line.categoryId}
          categoryName={line.name}
          month={month}
          currency={currency}
          value={line.budget === null ? "" : fromUnits(line.budget)}
        />
      </div>
      <Fit className="hidden text-right text-sm sm:block">
        <Money value={line.actual} currency={currency} />
      </Fit>
      <span className={cn("hidden min-w-0 text-right text-sm wrap-anywhere tabular-nums sm:block", over ? "text-destructive" : "text-muted-foreground")}>
        {remainingText}
      </span>
      <p className="col-span-2 text-xs text-muted-foreground sm:hidden">
        {format.money(line.actual, currency)} {actualLabel} · <span className={cn(over && "text-destructive")}>{remainingText}</span>
      </p>
    </li>
  );
}
