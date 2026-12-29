import { Tag } from "lucide-react";

import { Fit } from "@/components/fit";
import { AppPage } from "@/components/layout/app-page";
import { MissingRates } from "@/components/missing-rates";
import { Money } from "@/components/money";
import { RowLink } from "@/components/row-link";
import { AddTagDialog, TagActions } from "@/components/settings/tag-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { tagDot } from "@/lib/tags";
import { cn } from "@/lib/utils";
import { activity, mainType, total } from "@/server/activity";
import { getFormat } from "@/server/format";
import { entryTagIds, listTags, requireFinance } from "@/server/queries";

export const metadata = { title: "Tags" };

/** Name, total and last used; narrow lists leave the last one out. */
const columns = "grid min-w-0 flex-1 items-center grid-cols-[minmax(0,1fr)_5.5rem] gap-x-2 @xl:gap-x-3 @xl:grid-cols-[minmax(0,1fr)_8.5rem_6rem]";

export default async function TagsPage() {
  const format = await getFormat();
  const { workspaceId, settings } = await requireFinance();
  const base = settings.baseCurrency;
  const [tags, { lines, missing }] = await Promise.all([listTags(workspaceId), activity(workspaceId, { everything: true }, base)]);
  const tagged = await entryTagIds(workspaceId);

  return (
    <AppPage
      title="Tags"
      description="Label transactions across categories, then filter by them."
      actions={tags.length > 0 && <AddTagDialog />}
    >
      <MissingRates currencies={missing} base={base} />
      <Card>
        <CardContent className="@container px-3 pt-5 sm:px-5">
        {tags.length === 0 ? (
          <EmptyState
            icon={<Tag className="size-5" />}
            title="No tags yet"
            description="Tags group transactions that belong together, like a trip, a renovation or tax-deductible costs."
            action={<AddTagDialog />}
            className="border-0 py-8"
          />
        ) : (
          <div>
            {/* Headings for the eye; each cell says what it is to a screen reader. */}
            <div aria-hidden="true" className="hidden gap-2 border-b border-border pb-2 text-xs font-medium text-muted-foreground @xl:flex">
              <span className={columns}>
                <span className="pl-11">Name</span>
                <span className="text-right">Total</span>
                <span className="text-right">Last used</span>
              </span>
              <span className="w-9 shrink-0" />
            </div>
            <ul className="divide-y divide-border">
            {tags.map((tag) => {
              const own = lines.filter((line) => tagged.get(line.entryId)?.has(tag.id));
              const income = mainType(own) === "income";
              const units = total(own.filter((line) => line.type === mainType(own)));
              return (
              <li key={tag.id} className="flex items-center gap-2 py-1">
                <RowLink href={`/tags/${tag.id}`} className={cn(columns, "-mx-2 px-2 py-2")}>
                  <span className="flex min-w-0 items-center gap-3">
                    {/* The dot sits where a payee's mark does, so the names line up the same way. */}
                    <span className="grid size-8 shrink-0 place-items-center" aria-hidden="true">
                      <span className={cn("size-2.5 rounded-full", tagDot(tag.color))} />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-sm font-medium break-words @xl:truncate">{tag.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {tag.entries} transaction{tag.entries === 1 ? "" : "s"}
                      </span>
                    </span>
                  </span>
                  <span className="min-w-0 text-right text-sm">
                    <span className="sr-only">{income ? "Received: " : "Spent: "}</span>
                    <Fit>{income ? <Money value={units} currency={base} tone="flow" sign="exceptZero" /> : <Money value={units} currency={base} />}</Fit>
                  </span>
                  <span className="hidden text-right text-sm text-muted-foreground @xl:block">
                    <span className="sr-only">Last used: </span>
                    {tag.last ? format.nearDate(tag.last) : "Never"}
                  </span>
                </RowLink>
                <TagActions
                  compact
                  tag={{ id: tag.id, name: tag.name, color: tag.color }}
                  entries={tag.entries}
                />
              </li>
              );
            })}
            </ul>
          </div>
        )}
      </CardContent>
      </Card>
    </AppPage>
  );
}
