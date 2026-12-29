import { Plus, Target } from "lucide-react";
import Link from "next/link";

import { GoalList } from "@/components/goals/goal-list";
import { NewGoalDialog } from "@/components/goals/new-goal-dialog";
import { AppPage } from "@/components/layout/app-page";
import { MissingRates } from "@/components/missing-rates";
import { Money } from "@/components/money";
import { StatTile } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { EditOnly } from "@/components/workspace";
import { goalTotals } from "@/lib/goals";
import { allows } from "@/lib/workspaces";
import { getFormat } from "@/server/format";
import { latestRates, listGoals, requireFinance, toBase } from "@/server/queries";

export const metadata = { title: "Goals" };

/** Savings goals with how far along they are and what it takes to get there in time. */
export default async function GoalsPage({ searchParams }: PageProps<"/goals">) {
  const format = await getFormat();
  const { new: asked } = await searchParams;
  const { workspaceId, role, settings, today } = await requireFinance();
  const base = settings.baseCurrency;
  const [goals, rates] = await Promise.all([listGoals(workspaceId, today), latestRates(workspaceId, base)]);

  const { saved: savedByCurrency, targets: targetByCurrency } = goalTotals(goals);
  const totalSaved = toBase(savedByCurrency, base, rates);
  const totalTarget = toBase(targetByCurrency, base, rates);
  // Then the rows add up to more than the summary, which needs saying.
  const linked = goals.flatMap((goal) => goal.accountId ?? []);
  const shared = new Set(linked).size < linked.length;

  return (
    <AppPage
      title="Goals"
      description="What you are saving towards. Link an account and progress follows its balance."
      actions={
        <EditOnly>
          <Button render={<Link href="/goals?new=1" />}>
            <Plus className="size-4" /> Add goal
          </Button>
        </EditOnly>
      }
    >
      {asked && allows(role, "editor") && <NewGoalDialog workspaceId={workspaceId} baseCurrency={base} />}
      {goals.length === 0 ? (
        <EmptyState
          icon={<Target className="size-5" />}
          title="No goals yet"
          description={<EditOnly>Set a target for an emergency fund, a holiday or a house, and see how much to put aside each month.</EditOnly>}
          action={
            <EditOnly>
              <Button render={<Link href="/goals?new=1" />}>Add a goal</Button>
            </EditOnly>
          }
        />
      ) : (
        <>
          <section aria-label="Summary" className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4">
            <StatTile label="Saved towards goals" value={<Money value={totalSaved.total} currency={base} />} note={`of ${format.money(totalTarget.total, base)}`} />
            <StatTile
              label="Still to save"
              value={<Money value={totalTarget.total - totalSaved.total} currency={base} />}
              note={
                shared ? "Money in a shared account counts once" : `Across ${goals.length} goal${goals.length === 1 ? "" : "s"}`
              }
            />
            <StatTile
              label="Reached"
              value={`${goals.filter((g) => g.reached).length} of ${goals.length}`}
              note="Goals at their target"
            />
          </section>
          <MissingRates currencies={[...totalSaved.missing, ...totalTarget.missing]} base={base} lead="The totals leave out" />
          <Card>
            <CardContent className="pt-5">
              <GoalList goals={goals} />
            </CardContent>
          </Card>
        </>
      )}
    </AppPage>
  );
}
