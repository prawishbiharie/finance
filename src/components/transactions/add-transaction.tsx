import { cacheLife } from "next/cache";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentSession } from "@/lib/session";
import { accountOptions, lastTimes, latestRates, payeeDefaults, recentCounterparties, tagOptions, usedCurrencies } from "@/server/queries";
import { storageEnabled } from "@/server/s3";
import { listRules } from "@/server/rules";
import { getSettings } from "@/server/service";
import { openWorkspace } from "@/server/workspaces";
import { AddTransactionDialog, AddTransactionForm, type AddTransactionData } from "./add-transaction-dialog";

/**
 * The form's accounts, categories, currencies, payees and tags. A private cache like the session
 * (see lib/session.ts), so it rides along in the App Shell; every change to the books refreshes
 * the router (`revalidatePath("/", "layout")`), which drops it, so a new account or tag shows up.
 */
async function loadOptions(): Promise<AddTransactionData | null> {
  "use cache: private";
  cacheLife("minutes");
  const session = await getCurrentSession();
  const workspace = session && (await openWorkspace(session.user.id));
  const settings = workspace && (await getSettings(workspace.id));
  if (!settings) return null;
  const workspaceId = workspace.id;
  const [accounts, currencies, counterparties, tags, rules, presets, last, rates] = await Promise.all([
    accountOptions(workspaceId),
    usedCurrencies(workspaceId, settings.baseCurrency),
    recentCounterparties(workspaceId),
    tagOptions(workspaceId),
    listRules(workspaceId),
    payeeDefaults(workspaceId),
    lastTimes(workspaceId),
    latestRates(workspaceId, settings.baseCurrency),
  ]);
  return {
    accounts,
    currencies,
    counterparties,
    tags,
    rules,
    rates: Object.fromEntries([...rates].map(([currency, { rate }]) => [currency, rate])),
    payeeDefaults: presets,
    lastTimes: last,
    baseCurrency: settings.baseCurrency,
    timeZone: settings.timeZone,
    storageEnabled,
  };
}

async function Form() {
  return <AddTransactionForm data={await loadOptions()} />;
}

function FormLoading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-4">
      <Skeleton className="h-9" />
      <Skeleton className="h-72" />
    </div>
  );
}

/**
 * The add-transaction dialog, once for the whole signed-in area (rendered by the app layout).
 * Open it with `<AddTransactionButton>`, `<AddTransactionTrigger>` or `openAddTransaction()`.
 */
export function AddTransaction() {
  return (
    <AddTransactionDialog>
      <Suspense fallback={<FormLoading />}>
        <Form />
      </Suspense>
    </AddTransactionDialog>
  );
}
