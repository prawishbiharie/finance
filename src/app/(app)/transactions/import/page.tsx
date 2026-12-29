import Link from "next/link";

import { ImportForm } from "@/components/transactions/import-form";
import { AppPage } from "@/components/layout/app-page";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { accountOptions, requireRole } from "@/server/queries";

export const metadata = { title: "Import" };

/** Brings a bank's file into one account. */
export default async function ImportPage() {
  const { workspaceId, today } = await requireRole("editor");
  const accounts = await accountOptions(workspaceId);

  return (
    <AppPage
      section={{ label: "Transactions", href: "/transactions" }}
      title="Import"
      description="Bring in a CSV, OFX, QFX or QIF file from your bank or card."
    >
      {accounts.money.length === 0 ? (
        <EmptyState
          title="Add an account first"
          description="Imported transactions are booked on one of your accounts."
          action={<Button render={<Link href="/accounts" />}>Go to accounts</Button>}
        />
      ) : (
        <ImportForm accounts={accounts} today={today} />
      )}
    </AppPage>
  );
}
