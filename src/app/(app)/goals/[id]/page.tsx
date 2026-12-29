import { Pencil } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { HistoryButton } from "@/components/audit/history-link";
import { GoalIcon } from "@/components/goals/goal-icon";
import { BalanceChart } from "@/components/accounts/balance-chart";
import { Detail, DetailLayout, DetailList, SummaryCard } from "@/components/detail-page";
import { DeleteGoalButton } from "@/components/goals/goal-actions";
import { AppPage } from "@/components/layout/app-page";
import { MeterBar } from "@/components/meter-bar";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EditOnly } from "@/components/workspace";
import { formatMonth, type IsoDate } from "@/lib/dates";
import { goalPercent } from "@/lib/goals";
import { rangeNote, rangeStart, sampleDays } from "@/lib/ranges";
import { getFormat } from "@/server/format";
import { itemTitle } from "@/server/page-title";
import { accountPace, accountTrends, firstEntryDate, listGoals, requireFinance, type GoalWithProgress } from "@/server/queries";

export async function generateMetadata({ params }: PageProps<"/goals/[id]">) {
  return itemTitle("goal", (await params).id, "Goal");
}

export default async function GoalPage({ params }: PageProps<"/goals/[id]">) {
  const format = await getFormat();
  const { workspaceId, today } = await requireFinance();
  const { id } = await params;
  const goal = (await listGoals(workspaceId, today)).find((g) => g.id === id);
  if (!goal) notFound();

  const late = !goal.reached && goal.monthsLeft === 0;

  return (
    <AppPage
      section={{ label: "Goals", href: "/goals" }}
      title={goal.name}
      ownTitle
      actions={
        <>
          <HistoryButton filters={{ item: goal.id }} name={goal.name} />
          <EditOnly>
            <Button variant="outline" render={<Link href={`/goals/${id}/edit`} />}>
              <Pencil className="size-4" /> Edit
            </Button>
          </EditOnly>
          <DeleteGoalButton goalId={goal.id} name={goal.name} />
        </>
      }
    >
      <DetailLayout
        side={
          <>
            {goal.perMonth !== null && (
              <Card>
                <CardHeader>
                  <CardTitle>To reach it</CardTitle>
                </CardHeader>
                <CardContent className="text-sm">
                  {late ? (
                    <p className="text-destructive">The target date has passed.</p>
                  ) : (
                    <p className="text-muted-foreground">
                      Save <Money value={goal.perMonth} currency={goal.currency} className="font-medium text-foreground" /> a
                      month until {formatMonth(goal.targetDate!)}.
                    </p>
                  )}
                </CardContent>
              </Card>
            )}
            {goal.accountId && !goal.reached && <PaceCard workspaceId={workspaceId} goal={goal} accountId={goal.accountId} today={today} />}
            <Card>
              <CardHeader>
                <CardTitle>Details</CardTitle>
              </CardHeader>
              <CardContent>
                <DetailList className="-my-2.5">
                  <Detail label="Target">
                    <Money value={goal.target} currency={goal.currency} />
                  </Detail>
                  {!goal.reached && (
                    <Detail label="To go">
                      <Money value={goal.left} currency={goal.currency} />
                    </Detail>
                  )}
                  <Detail label="Follows">
                    {goal.accountId ? (
                      <Link href={`/accounts/${goal.accountId}`} className="underline-offset-4 hover:underline">
                        {goal.accountName}
                      </Link>
                    ) : (
                      "Updated by hand"
                    )}
                  </Detail>
                </DetailList>
              </CardContent>
            </Card>
          </>
        }
      >
        <SummaryCard
          title={goal.name}
          mark={<GoalIcon className="size-11" />}
          subtitle={goal.targetDate ? `By ${formatMonth(goal.targetDate)}` : "No target date"}
          figure={<Money value={goal.saved} currency={goal.currency} />}
          badge={goal.reached && <Badge variant="success">Reached</Badge>}
          chart={
            <>
              <span className="flex items-center gap-3 text-sm">
                <MeterBar value={goal.saved} max={goal.target} label={`${goal.name} progress`} tone={goal.reached ? "reached" : "good"} />
                <span className="shrink-0 text-muted-foreground tabular-nums">{format.percent(goalPercent(goal), { digits: 0 })}</span>
              </span>
              {goal.accountId && <GoalChart workspaceId={workspaceId} goal={goal} accountId={goal.accountId} today={today} />}
            </>
          }
        />
      </DetailLayout>
    </AppPage>
  );
}

type Following = { workspaceId: string; goal: GoalWithProgress; accountId: string; today: IsoDate };

/** The account's balance on its way to the target, over the last year or since it was opened. */
async function GoalChart({ workspaceId, goal, accountId, today }: Following) {
  const format = await getFormat();
  const first = await firstEntryDate(workspaceId, accountId);
  const yearAgo = rangeStart("1y", today, first);
  // An account opened today has no line to draw yet.
  if (!first || first >= today) return null;
  const start = first > yearAgo ? first : yearAgo;
  const days = sampleDays(start, today);
  const balances = (await accountTrends(workspaceId, days, [{ id: accountId, type: "asset", currency: goal.currency }])).get(accountId)!;
  return (
    <BalanceChart
      days={days}
      balances={balances}
      currency={goal.currency}
      period={start === first ? `since ${format.date(first)}` : rangeNote("1y")}
      target={goal.target}
    />
  );
}

/** When the goal is reached if the account keeps growing as it did. */
async function PaceCard({ workspaceId, goal, accountId, today }: Following) {
  const format = await getFormat();
  const { months, pace } = await accountPace(workspaceId, { accountId, left: goal.left }, today);
  const over = months === 1 ? "month" : `${months} months`;
  const planned = goal.targetDate && goal.targetDate >= today ? goal.targetDate : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>At this pace</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
        {months === 0 ? (
          <p>It’s too early to say: {goal.accountName} needs at least a month of history.</p>
        ) : !pace ? (
          <p>
            {goal.accountName} hasn’t grown over the last {over}, so there is no date to go by.
          </p>
        ) : (
          <>
            <p className="text-lg font-semibold tracking-tight text-foreground">
              {pace.reach ? `Around ${formatMonth(pace.reach)}` : "More than 50 years away"}
            </p>
            {planned && (
              <p className={pace.reach && pace.reach <= planned ? "text-success" : "text-warning"}>
                {pace.reach && pace.reach <= planned ? "In time for" : "Later than"} your target date, {format.date(planned)}.
              </p>
            )}
            <p>
              Going by the last {over}, when {goal.accountName} grew by{" "}
              <Money value={pace.perMonth} currency={goal.currency} className="font-medium text-foreground" />
              {months > 1 && " a month on average"}.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
