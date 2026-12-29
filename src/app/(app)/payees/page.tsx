import { AppPage } from "@/components/layout/app-page";
import { HeaderSearch, ListControlsProvider, SortMenu } from "@/components/list-controls";
import { MissingRates } from "@/components/missing-rates";
import { AddPayeeButton } from "@/components/settings/payee-details-dialog";
import { PayeeFilterButton } from "@/components/settings/payee-filters";
import { PayeeList } from "@/components/settings/payee-list";
import { Card, CardContent } from "@/components/ui/card";
import { EditOnly } from "@/components/workspace";
import { payeeSorts } from "@/lib/payees";
import { activity, payeeSummaries } from "@/server/activity";
import { accountOptions, bankChoices, listPayees, requireFinance } from "@/server/queries";

export const metadata = { title: "Payees" };

export default async function PayeesPage() {
  const { workspaceId, settings, today } = await requireFinance();
  const base = settings.baseCurrency;
  const [payees, { lines, missing }, accounts, banks] = await Promise.all([
    listPayees(workspaceId),
    activity(workspaceId, { everything: true }, base),
    accountOptions(workspaceId),
    bankChoices(workspaceId),
  ]);
  const summaries = payeeSummaries(lines, today);

  return (
    <ListControlsProvider sort="name">
      <AppPage
        title="Payees"
        description="Shops, people and companies you pay or get paid by. Rename one to fix it everywhere, or to merge two."
        actions={
          <>
            {payees.length > 0 && (
              <>
                <HeaderSearch label="Search payees" />
                <PayeeFilterButton />
                <SortMenu options={payeeSorts} />
                <EditOnly>
                  <span aria-hidden="true" className="h-6 w-px bg-border max-sm:hidden" />
                </EditOnly>
              </>
            )}
            <AddPayeeButton accounts={accounts} banks={banks} />
          </>
        }
      >
        <MissingRates currencies={missing} base={base} />
        <Card>
          <CardContent className="px-3 pt-5 sm:px-5">
            <PayeeList accounts={accounts} banks={banks} currency={base} payees={payees.map((payee) => ({ ...payee, ...summaries.get(payee.name.toLowerCase()) }))} />
          </CardContent>
        </Card>
      </AppPage>
    </ListControlsProvider>
  );
}
