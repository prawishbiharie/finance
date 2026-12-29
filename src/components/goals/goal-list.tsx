import { use } from "react";

import { Fit } from "@/components/fit";
import { GoalActions } from "@/components/goals/goal-actions";
import { GoalIcon } from "@/components/goals/goal-icon";
import { MeterBar } from "@/components/meter-bar";
import { Money } from "@/components/money";
import { RowLink } from "@/components/row-link";
import { Badge } from "@/components/ui/badge";
import { formatMonth } from "@/lib/dates";
import { goalPercent } from "@/lib/goals";
import { cn } from "@/lib/utils";
import { getFormat } from "@/server/format";
import type { GoalWithProgress } from "@/server/queries";

/** Goal, progress, saved and to go; a narrow list stacks them. */
const columns =
  "grid min-w-0 flex-1 grid-cols-1 items-center gap-x-6 gap-y-2 @2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_8.5rem_9.5rem]";

/** Goals, soonest target date first; each links to its page. */
export function GoalList({ goals }: { goals: GoalWithProgress[] }) {
  return (
    <div className="@container">
      {/* Headings for the eye; each cell says what it is to a screen reader. */}
      <div aria-hidden="true" className="hidden gap-2 border-b border-border pb-2 text-xs font-medium text-muted-foreground @2xl:flex">
        <span className={columns}>
          <span>Goal</span>
          <span>Progress</span>
          <span className="text-right">Saved</span>
          <span className="text-right">To go</span>
        </span>
        <span className="w-9 shrink-0" />
      </div>
      <ul className="divide-y divide-border">
        {goals.map((goal) => (
          <GoalRow key={goal.id} goal={goal} />
        ))}
      </ul>
    </div>
  );
}

function GoalRow({ goal }: { goal: GoalWithProgress }) {
  const format = use(getFormat());
  const late = !goal.reached && goal.monthsLeft === 0;
  const plan = late ? "The target date has passed" : goal.perMonth !== null && `Save ${format.money(goal.perMonth, goal.currency)} a month`;
  return (
    <li className="flex items-start gap-2 py-1 @2xl:items-center">
      <RowLink href={`/goals/${goal.id}`} className={cn(columns, "-mx-2 px-2 py-2.5")}>
        <span className="flex min-w-0 items-center gap-3">
          <GoalIcon />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium">{goal.name}</span>
            <span className="text-xs text-muted-foreground">
              {goal.targetDate ? `By ${formatMonth(goal.targetDate)}` : "No target date"} ·{" "}
              {goal.accountName ? `Follows ${goal.accountName}` : "Updated by hand"}
            </span>
          </span>
        </span>
        <span className="flex items-center gap-3">
          <MeterBar value={goal.saved} max={goal.target} label={`${goal.name} progress`} tone={goal.reached ? "reached" : "good"} />
          <span aria-hidden="true" className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
            {format.percent(goalPercent(goal), { digits: 0 })}
          </span>
        </span>
        {/* No room for the last two columns: the same in words. */}
        <span className="flex flex-col text-xs text-muted-foreground @md:flex-row @md:flex-wrap @md:gap-x-4 @2xl:hidden">
          <span>
            <Money value={goal.saved} currency={goal.currency} className="font-medium text-foreground" /> of {format.money(goal.target, goal.currency)}
          </span>
          {goal.reached ? <Badge variant="success" className="self-start max-@md:mt-1.5">Reached</Badge> : <span>{format.money(goal.left, goal.currency)} to go</span>}
          {plan && <span className={cn(late && "text-destructive")}>{plan}</span>}
        </span>
        <span className="hidden min-w-0 text-right text-sm @2xl:block">
          <span className="sr-only">Saved: </span>
          <Fit>
            <Money value={goal.saved} currency={goal.currency} />
          </Fit>
          <span className="block text-xs text-muted-foreground">of {format.money(goal.target, goal.currency)}</span>
        </span>
        <span className="hidden min-w-0 text-right text-sm @2xl:block">
          <span className="sr-only">To go: </span>
          {goal.reached ? (
            <Badge variant="success">Reached</Badge>
          ) : (
            <Fit>
              <Money value={goal.left} currency={goal.currency} />
            </Fit>
          )}
          {plan && <span className={cn("block text-xs text-muted-foreground", late && "text-destructive")}>{plan}</span>}
        </span>
      </RowLink>
      <GoalActions goalId={goal.id} name={goal.name} />
    </li>
  );
}
