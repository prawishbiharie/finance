import { ClipboardList } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuditDownloadMenu, AuditFilterButton, AuditSearch } from "@/components/audit/audit-filters";
import { AuditList } from "@/components/audit/audit-list";
import { FilterChips, periodLabel, type Chip } from "@/components/filter-chips";
import { AppPage } from "@/components/layout/app-page";
import { Pager } from "@/components/pager";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { auditKinds, auditSubjects } from "@/lib/audit";
import { auditHref, parseAuditFilters, type AuditFilterParams } from "@/lib/audit-filters";
import { today as dayOf } from "@/lib/dates";
import { toQueryString } from "@/lib/entry-filters";
import { getFormat } from "@/server/format";
import { auditItemName, auditPeople, auditStart, listAudit, requireFinance } from "@/server/queries";

export const metadata = { title: "Audit log" };

export default async function AuditLogPage({ searchParams }: PageProps<"/audit-log">) {
  const format = await getFormat();
  const { workspaceId, settings, today } = await requireFinance();
  const { page: pageParam, ...filters } = parseAuditFilters(await searchParams);
  const [{ events, page, pages, total }, people, itemName] = await Promise.all([
    listAudit(workspaceId, { ...filters, page: pageParam }, settings.timeZone, format),
    auditPeople(workspaceId),
    filters.item ? auditItemName(workspaceId, filters.item) : undefined,
  ]);
  // A page past the end (an old link): go to the last page there is.
  if (events.length === 0 && total > 0) redirect(auditHref(filters) + (pages > 1 ? `${auditHref(filters).includes("?") ? "&" : "?"}page=${pages}` : ""));

  const without = (off: Partial<AuditFilterParams>) => auditHref({ ...filters, ...off });
  const chips: Chip[] = [];
  if (filters.item) chips.push({ label: itemName ?? "One item", href: without({ item: undefined }) });
  if (filters.q) chips.push({ label: `“${filters.q}”`, href: without({ q: undefined }) });
  if (filters.action) chips.push({ label: auditKinds[filters.action], href: without({ action: undefined }) });
  if (filters.type) chips.push({ label: auditSubjects[filters.type].label, href: without({ type: undefined }) });
  if (filters.who) chips.push({ label: people.find((one) => one.value === filters.who)?.label ?? "Someone", href: without({ who: undefined }) });
  if (filters.from || filters.to) chips.push({ label: periodLabel(filters, format), href: without({ from: undefined, to: undefined }) });
  const query = toQueryString(filters);
  const began = events.length === 0 ? await auditStart(workspaceId) : undefined;

  return (
    <AppPage
      title="Audit log"
      description="Every change to your books, who made it and when. Nothing here can be edited or removed."
      actions={
        <>
          <AuditSearch filters={filters} />
          <AuditFilterButton filters={filters} people={people} today={today} />
          <AuditDownloadMenu href={`/api/export/audit${query ? `?${query}` : ""}`} />
        </>
      }
    >
      <FilterChips chips={chips} clearHref="/audit-log" />
      <Card>
        <CardContent className="pt-5">
          {events.length > 0 ? (
            <AuditList events={events} timeZone={settings.timeZone} />
          ) : (
            <EmptyState
              icon={<ClipboardList className="size-5" />}
              title={chips.length > 0 ? "Nothing in the log matches" : "Nothing in the log yet"}
              description={
                began ? `The log began on ${format.date(dayOf(settings.timeZone, began))}. Changes from before that are not in it.` : "Changes you make from now on are listed here."
              }
              action={
                chips.length > 0 ? (
                  <Button variant="outline" render={<Link href="/audit-log" />}>
                    Clear filters
                  </Button>
                ) : undefined
              }
              className="border-0 py-16"
            />
          )}
        </CardContent>
      </Card>
      <Pager page={page} pages={pages} params={filters} basePath="/audit-log" />
    </AppPage>
  );
}
