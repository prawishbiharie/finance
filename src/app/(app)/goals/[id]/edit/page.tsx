import { notFound } from "next/navigation";

import { AppPage } from "@/components/layout/app-page";
import { GoalForm } from "@/components/goals/goal-form";
import { getFormat } from "@/server/format";
import { itemTitle } from "@/server/page-title";
import { accountOptions, listGoals, requireRole, usedCurrencies } from "@/server/queries";

export async function generateMetadata({ params }: PageProps<"/goals/[id]/edit">) {
  return itemTitle("goal", (await params).id, "Edit goal", (name) => `Edit ${name}`);
}

const savingKinds = ["bank", "cash", "savings", "investment"];

export default async function EditGoalPage({ params }: PageProps<"/goals/[id]/edit">) {
  const format = await getFormat();
  const { id } = await params;
  const { workspaceId, settings, today } = await requireRole("editor");
  const [goal] = await listGoals(workspaceId, today, { id });
  if (!goal) notFound();
  const [accounts, currencies] = await Promise.all([
    accountOptions(workspaceId, { keep: [goal.accountId] }),
    usedCurrencies(workspaceId, settings.baseCurrency),
  ]);

  return (
    <AppPage
      title={`Edit ${goal.name}`}
      section={{ label: "Goals", href: "/goals" }}
    >
      <div className="w-full max-w-2xl">
        <GoalForm
          goalId={goal.id}
          defaults={{
            name: goal.name,
            targetAmount: format.input(goal.targetAmount),
            currency: goal.currency,
            targetDate: goal.targetDate ?? "",
            accountId: goal.accountId ?? "",
            savedAmount: goal.accountId ? "" : format.input(goal.savedAmount),
          }}
          accounts={accounts.money.filter((a) => savingKinds.includes(a.kind))}
          currencies={currencies}
        />
      </div>
    </AppPage>
  );
}
