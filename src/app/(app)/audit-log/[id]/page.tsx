import Link from "next/link";
import { notFound } from "next/navigation";

import { AuditItems } from "@/components/audit/audit-items";
import { RestoreButton } from "@/components/audit/restore-button";
import { Detail, DetailLayout, DetailList } from "@/components/detail-page";
import { AppPage } from "@/components/layout/app-page";
import { Pager } from "@/components/pager";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { eventSummary, eventTitle } from "@/lib/audit-describe";
import { pageNumber } from "@/lib/entry-filters";
import { getFormat } from "@/server/format";
import { existingItems, getAuditEvent, requireFinance } from "@/server/queries";

export const metadata = { title: "Audit log" };

/** Records of a replaced backup, by what a person calls them. Lines and tags go with their transaction. */
const kinds = {
  finance_entry: "Transactions",
  finance_account: "Accounts and categories",
  finance_recurring: "Recurring items",
  finance_budget: "Budgets",
  finance_goal: "Goals",
  finance_payee: "Payees",
  finance_tag: "Tags",
  finance_rule: "Rules",
  finance_reconciliation: "Reconciliations",
};

export default async function AuditEventPage({ params, searchParams }: PageProps<"/audit-log/[id]">) {
  const format = await getFormat();
  const { workspaceId, settings } = await requireFinance();
  const [{ id }, { page: pageParam }] = await Promise.all([params, searchParams]);
  const found = /^\d{1,15}$/.test(id) ? await getAuditEvent(workspaceId, Number(id), pageNumber(pageParam), format) : undefined;
  if (!found) notFound();

  const { event, items, totals, page, pages, total, restored, restorable } = found;
  const existing = await existingItems(workspaceId, items);
  const own = items.filter((item) => !item.derived);
  const followed = items.filter((item) => item.derived);
  const title = eventTitle({ action: event.action, total: total - (pages > 1 ? 0 : followed.length) });
  const { name } = eventSummary({ ...event, items, total: pages > 1 ? total : own.length }, format);

  return (
    <AppPage
      section={{ label: "Audit log", href: "/audit-log" }}
      title={title}
      description={name}
      actions={restorable && <RestoreButton eventId={event.id} name={name ?? "it"} />}
    >
      <DetailLayout
        side={
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailList className="-my-2.5">
                <Detail label="When">{format.dateTime(event.at, settings.timeZone)}</Detail>
                <Detail label="Who">{event.actorName ?? "Not known"}</Detail>
                {event.detail?.device && <Detail label="Device">{event.detail.device}</Detail>}
                {event.detail?.ip && <Detail label="IP address">{event.detail.ip}</Detail>}
                {event.detail?.more && <Detail label="Repeated">Later attempts this hour aren’t listed</Detail>}
                {event.detail?.event && (
                  <Detail label="Undoes">
                    <Link href={`/audit-log/${event.detail.event}`} className="underline-offset-4 hover:underline">
                      The deletion
                    </Link>
                  </Detail>
                )}
                {event.detail?.format && <Detail label="Format">{event.detail.format}</Detail>}
                {restored && (
                  <Detail label="Restored">
                    <Link href={`/audit-log/${restored}`} className="underline-offset-4 hover:underline">
                      Yes, see when
                    </Link>
                  </Detail>
                )}
              </DetailList>
            </CardContent>
          </Card>
        }
      >
        <Card>
          <CardHeader>
            <CardTitle>What changed</CardTitle>
            {totals && <CardDescription>Everything was deleted and put back from the backup, in one go.</CardDescription>}
          </CardHeader>
          <CardContent>
            {totals ? (
              <DetailList className="-mt-2.5">
                {Object.entries(kinds).flatMap(([table, label]) => {
                  const count = totals.find((row) => row.table === table);
                  if (!count) return [];
                  return [
                    <Detail key={table} label={label}>
                      {format.count(count.before)} → {format.count(count.after)}
                    </Detail>,
                  ];
                })}
              </DetailList>
            ) : own.length > 0 ? (
              <AuditItems items={own} existing={existing} />
            ) : (
              <p className="text-sm text-muted-foreground">
                {event.action === "export"
                  ? "A copy of your data was downloaded. Nothing in the books changed."
                  : event.action.startsWith("access.")
                    ? "Nothing in the books changed."
                    : followed.length > 0
                      ? "Only what is below."
                      : "Nothing that shows: it was saved as it was."}
              </p>
            )}
          </CardContent>
        </Card>
        {followed.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Followed from it</CardTitle>
              <CardDescription>The app updated these by itself.</CardDescription>
            </CardHeader>
            <CardContent>
              <AuditItems items={followed} existing={existing} />
            </CardContent>
          </Card>
        )}
        <Pager page={page} pages={pages} params={{}} basePath={`/audit-log/${event.id}`} />
      </DetailLayout>
    </AppPage>
  );
}
