import Link from "next/link";
import { notFound } from "next/navigation";

import { EntriesCard, TopCard } from "@/components/activity-cards";
import { Detail, DetailLayout, SummaryCard } from "@/components/detail-page";
import { AppPage } from "@/components/layout/app-page";
import { MissingRates } from "@/components/missing-rates";
import { Money } from "@/components/money";
import { TagActions } from "@/components/settings/tag-dialog";
import { pageNumber } from "@/lib/entry-filters";
import { tagDot } from "@/lib/tags";
import { cn } from "@/lib/utils";
import { activity, largest, mainType, total } from "@/server/activity";
import { getFormat } from "@/server/format";
import { itemTitle } from "@/server/page-title";
import { listEntries, listTags, requireFinance } from "@/server/queries";

export async function generateMetadata({ params }: PageProps<"/tags/[id]">) {
  return itemTitle("tag", (await params).id, "Tag");
}

export default async function TagPage({ params, searchParams }: PageProps<"/tags/[id]">) {
  const format = await getFormat();
  const { workspaceId, settings, today } = await requireFinance();
  const { id } = await params;
  const { page } = await searchParams;
  const tag = (await listTags(workspaceId)).find((t) => t.id === id);
  if (!tag) notFound();
  const base = settings.baseCurrency;
  const [{ lines, missing }, list] = await Promise.all([
    activity(workspaceId, { tagId: id }, base),
    listEntries(workspaceId, { tagId: id, page: pageNumber(page) }, { day: today }),
  ]);
  // Leads with what it is mostly used on: a side job with a few costs is income.
  const income = mainType(lines) === "income";
  const main = lines.filter((line) => line.type === mainType(lines));
  const other = total(lines.filter((line) => line.type !== mainType(lines)));
  const dates = lines.map((line) => line.date).sort();

  return (
    <AppPage
      section={{ label: "Tags", href: "/tags" }}
      title={tag.name}
      ownTitle
      actions={<TagActions tag={{ id: tag.id, name: tag.name, color: tag.color }} entries={tag.entries} afterDelete="/tags" />}
    >
      <DetailLayout
        side={
          <TopCard
            title={income ? "Income by category" : "Spending by category"}
            currency={base}
            rows={largest(main, (line) => line.categoryId, 10).map(({ line, units }) => ({
              key: line.categoryId,
              name: (
                <Link href={`/categories/${line.categoryId}`} className="hover:underline">
                  {line.icon} {line.category}
                </Link>
              ),
              units,
            }))}
          />
        }
      >
        <SummaryCard
          title={tag.name}
          mark={<span className={cn("size-4 shrink-0 rounded-full", tagDot(tag.color))} aria-hidden="true" />}
          figure={<Money value={total(main)} currency={base} />}
          badge={<span className="text-xs text-muted-foreground">{income ? "Received" : "Spent"} in all</span>}
        >
          {other !== 0n && (
            <Detail label={income ? "Spent" : "Received"}>
              <Money value={other} currency={base} />
            </Detail>
          )}
          <Detail label="Transactions">{tag.entries}</Detail>
          {dates.length > 0 && (
            <Detail label="Period">
              {format.date(dates[0])} to {format.date(dates.at(-1)!)}
            </Detail>
          )}
        </SummaryCard>
        <MissingRates currencies={missing} base={base} />
        <EntriesCard entries={list.entries} page={list.page} pages={list.pages} basePath={`/tags/${tag.id}`} />
      </DetailLayout>
    </AppPage>
  );
}
