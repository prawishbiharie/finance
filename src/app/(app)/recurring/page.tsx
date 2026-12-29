import { NewRecurringDialog } from "@/components/recurring/new-recurring-dialog";
import { CalendarSync, Plus } from "lucide-react";
import Link from "next/link";

import { AppPage } from "@/components/layout/app-page";
import { MissingRates } from "@/components/missing-rates";
import { RecurringList } from "@/components/recurring/recurring-list";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { EditOnly } from "@/components/workspace";
import { allows } from "@/lib/workspaces";
import { accountOptions, latestRates, listRecurring, requireFinance, monthlyAmount, sumInBase } from "@/server/queries";

export const metadata = { title: "Recurring" };

/** What repeats. What is due from it is on Upcoming. */
export default async function RecurringPage({ searchParams }: PageProps<"/recurring">) {
  const params = await searchParams;
  const { workspaceId, role, settings, today } = await requireFinance();
  const base = settings.baseCurrency;

  const [series, accounts, rates] = await Promise.all([listRecurring(workspaceId), accountOptions(workspaceId), latestRates(workspaceId, base)]);

  // The list shows the monthly totals; this says which rates they lack.
  const monthly = sumInBase(series.filter((s) => !s.ended).map(monthlyAmount), base, rates);

  return (
    <AppPage
      title="Recurring"
      description="Bills, subscriptions and income that repeat."
      actions={
        <EditOnly>
          <Button render={<Link href="/recurring?new=1" />}>
            <Plus className="size-4" /> Add recurring
          </Button>
        </EditOnly>
      }
    >
      {params.new && allows(role, "editor") && (
        <NewRecurringDialog
          workspaceId={workspaceId}
          baseCurrency={base}
          today={today}
          accounts={accounts}
          type={typeof params.type === "string" ? params.type : undefined}
          from={typeof params.from === "string" ? params.from : undefined}
        />
      )}
      {series.length === 0 ? (
        <EmptyState
          icon={<CalendarSync className="size-5" />}
          title="Nothing recurring yet"
          description={<EditOnly>Add rent, subscriptions, insurance or your salary once. They show up on Upcoming when they are due, and you mark them paid in one click.</EditOnly>}
          action={
            <EditOnly>
              <Button render={<Link href="/recurring?new=1" />}>Add recurring</Button>
            </EditOnly>
          }
        />
      ) : (
        <>
          <MissingRates currencies={monthly.missing} base={base} />
          <RecurringList rows={series} baseCurrency={base} rates={rates} />
        </>
      )}
    </AppPage>
  );
}
