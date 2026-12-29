import { notFound } from "next/navigation";

import { AppPage } from "@/components/layout/app-page";
import { RecurringForm } from "@/components/recurring/recurring-form";
import { getFormat } from "@/server/format";
import { itemTitle } from "@/server/page-title";
import { accountOptions, getRecurring, recentCounterparties, requireRole, usedCurrencies } from "@/server/queries";

export async function generateMetadata({ params }: PageProps<"/recurring/[id]/edit">) {
  return itemTitle("recurring", (await params).id, "Edit recurring", (name) => `Edit ${name}`);
}

export default async function EditRecurringPage({ params }: PageProps<"/recurring/[id]/edit">) {
  const format = await getFormat();
  const { id } = await params;
  const { workspaceId, settings } = await requireRole("editor");
  const recurring = await getRecurring(workspaceId, id);
  if (!recurring) notFound();
  const [accounts, currencies, payees] = await Promise.all([
    accountOptions(workspaceId, { keep: [...recurring.categories.map((category) => category.id), recurring.accountId] }),
    usedCurrencies(workspaceId, settings.baseCurrency),
    recentCounterparties(workspaceId),
  ]);

  return (
    <AppPage
      title={`Edit ${recurring.name}`}
      section={{ label: "Recurring", href: "/recurring" }}
    >
      <div className="w-full max-w-3xl">
        <RecurringForm
          recurringId={id}
          defaults={{
            type: recurring.type,
            name: recurring.name,
            description: recurring.description ?? "",
            amount: format.input(recurring.amount),
            currency: recurring.currency,
            categoryId: recurring.splits ? "" : recurring.categoryId,
            splits: (recurring.splits ?? []).map((line) => ({ ...line, amount: format.input(line.amount) })),
            accountId: recurring.accountId ?? "",
            frequency: recurring.frequency,
            nextDate: recurring.nextDate,
            endDate: recurring.endDate ?? "",
          }}
          accounts={accounts}
          currencies={currencies}
          payees={payees}
        />
      </div>
    </AppPage>
  );
}
