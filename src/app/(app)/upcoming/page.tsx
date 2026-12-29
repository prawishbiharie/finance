import { CalendarClock } from "lucide-react";
import Link from "next/link";

import { BillsView } from "@/components/bills/bills-view";
import { AppPage } from "@/components/layout/app-page";
import { LinkSelect } from "@/components/link-select";
import { MissingRates } from "@/components/missing-rates";
import { Money } from "@/components/money";
import { UpcomingList } from "@/components/recurring/upcoming-list";
import { SegmentedNav } from "@/components/segmented-nav";
import { StatTile } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { EditOnly } from "@/components/workspace";
import { parseUpcomingPeriod, upcomingPageHref, upcomingPeriods, upcomingUntil, type UpcomingPeriod } from "@/lib/upcoming";
import { getFormat } from "@/server/format";
import { storageEnabled } from "@/server/s3";
import {
  accountOptions,
  latestRates,
  listDocuments,
  payTo,
  requireFinance,
  summarizeUpcoming,
  upcoming,
} from "@/server/queries";

export const metadata = { title: "Upcoming" };

const views = [
  { value: "due", label: "Due" },
  { value: "bills", label: "Bills and invoices" },
] as const;

/** What is still to pay or receive: the next occurrences of recurring items, and open bills and invoices. */
export default async function UpcomingPage({ searchParams }: PageProps<"/upcoming">) {
  const format = await getFormat();
  const params = await searchParams;
  const view = views.find((v) => v.value === params.view)?.value ?? "due";
  const { workspaceId, settings, today } = await requireFinance();
  const base = settings.baseCurrency;
  const period = parseUpcomingPeriod(params.period);
  const until = upcomingUntil(period, today);

  const [due, documents, accounts, rates, details] = await Promise.all([
    upcoming(workspaceId, today, until),
    view === "bills"
      ? Promise.all([
          listDocuments(workspaceId, "payable", today, { status: "all" }),
          listDocuments(workspaceId, "receivable", today, { status: "all" }),
        ]).then(([payables, receivables]) =>
          [...payables, ...receivables].sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")),
        )
      : Promise.resolve([]),
    accountOptions(workspaceId),
    latestRates(workspaceId, base),
    payTo(workspaceId),
  ]);

  // Open bills come whatever their date. The list and the totals are of the same items.
  const items = due.filter((item) => item.date === null || item.date <= until);
  const summary = summarizeUpcoming(items, base, rates);
  const note = ({ dated, undated }: { dated: number; undated: number }) =>
    `${dated} item${dated === 1 ? "" : "s"} by ${format.nearDate(until, today)}${undated ? `, ${undated} without a due date` : ""}`;

  return (
    <AppPage
      title="Upcoming"
      description="Everything still to pay or receive."
      actions={
        view === "due" && (
          <LinkSelect
            label="Period"
            value={period}
            options={(Object.keys(upcomingPeriods) as UpcomingPeriod[]).map((key) => ({
              value: key,
              label: upcomingPeriods[key],
              href: upcomingPageHref({ period: key }),
            }))}
          />
        )
      }
    >
      <section aria-label="Summary" className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4">
        <StatTile
          label="Left to pay"
          value={<Money value={summary.toPay.total} currency={base} />}
          note={note(summary.toPay)}
        />
        <StatTile
          label="Still to receive"
          value={<Money value={summary.toReceive.total} currency={base} />}
          note={note(summary.toReceive)}
        />
        <StatTile
          label="Overdue"
          value={<span className={summary.overdue ? "text-destructive" : undefined}>{summary.overdue}</span>}
          note={summary.overdue ? <EditOnly fallback="Past their date">Mark them paid; recurring ones can be skipped</EditOnly> : "Nothing overdue"}
        />
      </section>

      <MissingRates currencies={summary.missing} base={base} />

      <SegmentedNav
        label="View"
        items={views.map((v) => ({
          href: upcomingPageHref({ view: v.value === "bills" ? "bills" : undefined, period }),
          label: v.label,
          active: view === v.value,
        }))}
      />

      {view === "bills" ? (
        <BillsView
          documents={documents}
          status={typeof params.status === "string" ? params.status : undefined}
          period={period}
          accounts={accounts}
          today={today}
          storageEnabled={storageEnabled}
          payTo={details}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="size-5" />}
          title="Nothing due"
          description={`Nothing to pay or receive by ${format.nearDate(until, today)}.`}
          action={
            <EditOnly>
              <Button variant="outline" render={<Link href="/recurring?new=1" />}>Add recurring</Button>
            </EditOnly>
          }
        />
      ) : (
        <UpcomingList
          items={items}
          until={until}
          accounts={accounts}
          today={today}
          storageEnabled={storageEnabled}
          payTo={details}
        />
      )}
    </AppPage>
  );
}
