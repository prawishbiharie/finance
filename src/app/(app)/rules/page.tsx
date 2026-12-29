import { AppPage } from "@/components/layout/app-page";
import { HeaderSearch, ListControlsProvider } from "@/components/list-controls";
import { AddRuleButton, RuleList } from "@/components/settings/rule-list";
import { Card, CardContent } from "@/components/ui/card";
import { EditOnly } from "@/components/workspace";
import { accountOptions, recentCounterparties, requireFinance, tagOptions } from "@/server/queries";
import { listRules } from "@/server/rules";

export const metadata = { title: "Rules" };

export default async function RulesPage() {
  const { workspaceId, settings } = await requireFinance();
  const [rules, accounts, tags, payees] = await Promise.all([
    listRules(workspaceId),
    accountOptions(workspaceId),
    tagOptions(workspaceId),
    recentCounterparties(workspaceId),
  ]);

  const options = { categories: { expense: accounts.expense, income: accounts.income }, tags, payees, baseCurrency: settings.baseCurrency };

  return (
    <ListControlsProvider>
      <AppPage
        title="Rules"
        description="Fill in the category and tags, and tidy the payee’s name. Rules apply from top to bottom, so a lower one has the final say."
        actions={
          rules.length > 0 && (
            <>
              <HeaderSearch label="Search rules" />
              <EditOnly>
                <span aria-hidden="true" className="h-6 w-px bg-border max-sm:hidden" />
                <AddRuleButton {...options} />
              </EditOnly>
            </>
          )
        }
      >
        <Card>
          <CardContent className="pt-5">
            <RuleList rules={rules} {...options} />
          </CardContent>
        </Card>
      </AppPage>
    </ListControlsProvider>
  );
}
