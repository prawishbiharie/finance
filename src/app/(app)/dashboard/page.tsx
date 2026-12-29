import { Plus, Wallet } from "lucide-react";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { Board, BoardActions, BoardProvider } from "@/components/dashboard/board";
import { GettingStarted } from "@/components/dashboard/getting-started";
import { Widget, type WidgetContext } from "@/components/dashboard/widgets";
import { AppPage } from "@/components/layout/app-page";
import { MissingRates } from "@/components/missing-rates";
import { AddTransactionButton } from "@/components/transactions/add-transaction-dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { EditOnly } from "@/components/workspace";
import { accountKinds } from "@/lib/accounts";
import type { WidgetTypeId } from "@/lib/dashboard";
import { GETTING_STARTED_COOKIE, isDismissed, setupSteps } from "@/lib/getting-started";
import { allows } from "@/lib/workspaces";
import { getDashboardLayout } from "@/server/dashboard";
import { getFormat } from "@/server/format";
import { latestRates, listAccounts, netWorth, recentEntries, requireFinance, setupProgress, toBase } from "@/server/queries";
import { storageEnabled } from "@/server/s3";

export const metadata = { title: "Dashboard" };

function greeting(timeZone: string, name: string) {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(new Date()));
  const part = hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const first = name.trim().split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}

/** The daily starting point: the widgets this user chose, where they put them. */
export default async function DashboardPage() {
  // Cookies can't be read any more once the request has ended, so not after the queries.
  const [{ workspaceId, role, user, settings, today }, cookieStore, format] = await Promise.all([requireFinance(), cookies(), getFormat()]);
  const base = settings.baseCurrency;
  const rates = await latestRates(workspaceId, base);
  const [accounts, recent, progress, layout] = await Promise.all([
    listAccounts(workspaceId),
    recentEntries(workspaceId, today, 1),
    setupProgress(workspaceId),
    getDashboardLayout(workspaceId, user.id),
  ]);
  const firstName = (user.displayName || user.name).trim().split(/\s+/)[0];
  // Without file storage a receipt can never be attached, so that step would never tick off.
  const steps = setupSteps.filter((step) => step.key !== "receipt" || storageEnabled);
  const showSetup = allows(role, "editor") && !isDismissed(cookieStore.get(GETTING_STARTED_COOKIE)?.value, workspaceId) && steps.some((step) => !progress[step.key]);

  const moneyAccounts = accounts.filter((a) => accountKinds[a.kind].group === "money");
  const { missing } = toBase(netWorth(accounts), base, rates);
  const empty = recent.length === 0 && moneyAccounts.every((a) => a.balances.size === 0);

  const unavailable: WidgetTypeId[] = showSetup ? [] : ["gettingStarted"];
  const items = layout.items.filter((item) => !unavailable.includes(item.type));
  const context: WidgetContext = {
    workspaceId,
    base,
    today,
    rates,
    accounts: moneyAccounts,
    owed: accounts.filter((a) => a.kind === "receivable" || a.kind === "payable"),
    setup: { steps, done: progress, name: firstName },
  };
  // Each widget streams in on its own, so a slow one does not hold up the rest.
  const content = Object.fromEntries(
    items.map((item) => [
      item.id,
      <Suspense key={item.id} fallback={<Skeleton className="h-full min-h-32 w-full rounded-xl" />}>
        <Widget item={item} context={context} />
      </Suspense>,
    ]),
  );

  return (
    <BoardProvider initial={layout.items} unavailable={unavailable}>
      <AppPage
        title={`${greeting(settings.timeZone, firstName)}!`}
        description={format.longDay(today)}
        actions={
          <>
            {!empty && <BoardActions />}
            <AddTransactionButton>
              <Plus className="size-4" /> Add transaction
            </AddTransactionButton>
          </>
        }
      >
        <MissingRates currencies={missing} base={base} />
        {empty ? (
          // The getting-started list already says where to begin.
          showSetup ? (
            <GettingStarted {...context.setup} />
          ) : (
            <EmptyState
              icon={<Wallet className="size-5" />}
              title={allows(role, "editor") ? "Start with your accounts" : "Nothing here yet"}
              description={<EditOnly>Add your bank accounts, cards and savings with their current balance, then record what comes in and goes out.</EditOnly>}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <EditOnly>
                    <Button render={<Link href="/accounts" />}>Add accounts</Button>
                  </EditOnly>
                  <AddTransactionButton variant="outline">Add a transaction</AddTransactionButton>
                </div>
              }
            />
          )
        ) : (
          <Board content={content} accounts={moneyAccounts.map(({ id, name }) => ({ id, name }))} />
        )}
      </AppPage>
    </BoardProvider>
  );
}
