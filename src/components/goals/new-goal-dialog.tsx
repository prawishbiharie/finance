import { RouteDialog } from "@/components/form/route-dialog";
import { GoalForm } from "@/components/goals/goal-form";
import { accountOptions, usedCurrencies } from "@/server/queries";

const savingKinds = ["bank", "cash", "savings", "investment"];

export async function NewGoalDialog({ workspaceId, baseCurrency }: { workspaceId: string; baseCurrency: string }) {
  const [accounts, currencies] = await Promise.all([accountOptions(workspaceId), usedCurrencies(workspaceId, baseCurrency)]);
  const savings = accounts.money.filter((a) => savingKinds.includes(a.kind));
  const preferred = savings.find((a) => a.kind === "savings");

  return (
    <RouteDialog title="Add goal" closeHref="/goals">
      <GoalForm
        inDialog
        defaults={{
          name: "",
          targetAmount: "",
          currency: preferred?.currency ?? baseCurrency,
          targetDate: "",
          accountId: preferred?.id ?? "",
          savedAmount: "",
        }}
        accounts={savings}
        currencies={currencies}
      />
    </RouteDialog>
  );
}
