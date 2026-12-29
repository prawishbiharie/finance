import { notFound, redirect } from "next/navigation";

import { AppPage } from "@/components/layout/app-page";
import { editableKinds, editDefaults } from "@/components/transactions/record-defaults";
import { RecordForm } from "@/components/transactions/record-form";
import { getFormat } from "@/server/format";
import { itemTitle } from "@/server/page-title";
import { accountOptions, getEntry, recentCounterparties, requireRole, tagOptions, usedCurrencies } from "@/server/queries";
import { storageEnabled } from "@/server/s3";

export async function generateMetadata({ params }: PageProps<"/transactions/[id]/edit">) {
  return itemTitle("transaction", (await params).id, "Edit transaction", (name) => `Edit ${name}`);
}

export default async function EditTransactionPage({ params }: PageProps<"/transactions/[id]/edit">) {
  const { workspaceId, settings, today } = await requireRole("editor");
  const { id } = await params;

  const detail = await getEntry(workspaceId, id, today);
  if (!detail) notFound();
  const [accounts, currencies, counterparties, tags] = await Promise.all([
    accountOptions(workspaceId, { keep: detail.postings.map((posting) => posting.accountId) }),
    usedCurrencies(workspaceId, settings.baseCurrency),
    recentCounterparties(workspaceId),
    tagOptions(workspaceId),
  ]);
  if (!(editableKinds as readonly string[]).includes(detail.entry.kind)) redirect(`/transactions/${id}`);
  const edit = editDefaults(detail, accounts.money, await getFormat());

  return (
    <AppPage
      section={{ label: "Transactions", href: "/transactions" }}
      title="Edit transaction"
    >
      <div className="w-full max-w-3xl">
        <RecordForm
          type={edit.type}
          entryId={id}
          flowDefaults={edit.flowDefaults}
          transferDefaults={edit.transferDefaults}
          attachments={detail.attachments}
          accounts={accounts}
          currencies={currencies}
          counterparties={counterparties}
          tags={tags}
          baseCurrency={settings.baseCurrency}
          today={today}
          storageEnabled={storageEnabled}
        />
      </div>
    </AppPage>
  );
}
