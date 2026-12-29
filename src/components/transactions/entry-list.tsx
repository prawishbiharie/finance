import { Paperclip } from "lucide-react";
import { Fragment, use } from "react";

import { Money } from "@/components/money";
import { PayeeAvatar } from "@/components/payee-avatar";
import { RowLink } from "@/components/row-link";
import { TagChip } from "@/components/tag-chip";
import { SelectBox } from "@/components/transactions/selection";
import { Badge } from "@/components/ui/badge";
import { formatWeekday } from "@/lib/dates";
import type { Format } from "@/lib/format";
import { billLabels, entryKinds } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { getFormat } from "@/server/format";
import type { EntryRow } from "@/server/queries";

/**
 * The signed amount of a transaction, plus what the account was charged when that differs. In a
 * list of one category, a split shows its part on that category, and what it is part of.
 */
export function EntryAmount({ entry, className }: { entry: Pick<EntryRow, "kind" | "total" | "currency" | "money"> & Partial<Pick<EntryRow, "part">>; className?: string }) {
  const format = use(getFormat());
  const flow = entryKinds[entry.kind].flow;
  const total = entry.part?.total ?? entry.total;
  const value = flow === "out" ? -total : total;
  const charged = !entry.part && entry.money && entry.money.currency !== entry.currency ? entry.money : undefined;
  return (
    <span className={cn("flex flex-col items-end", className)}>
      <Money
        value={value}
        currency={entry.currency}
        sign={flow === "neutral" ? "auto" : "exceptZero"}
        tone={flow === "neutral" ? "none" : "flow"}
        className="font-medium"
      />
      {entry.part && <span className="text-xs text-muted-foreground">of {format.money(entry.total, entry.currency)}</span>}
      {charged && (
        <Money
          value={charged.amount < 0n ? -charged.amount : charged.amount}
          currency={charged.currency}
          className="text-xs text-muted-foreground"
        />
      )}
    </span>
  );
}

/** Kinds that read clearly from their amount and category; the rest get a badge. */
const plainKinds = new Set(["expense", "income"]);

/** The badge and account column of a row; a bill or invoice shows its state and where it was paid from. */
function rowLabels(entry: EntryRow, format: Format) {
  if (entry.bill && (entry.kind === "payable" || entry.kind === "receivable")) {
    const { badge, variant, account } = billLabels(entry.kind, entry.bill, format);
    return { badge, variant, account, unpaid: entry.bill.settledVia.length === 0 };
  }
  return {
    // Without categories (transfers) the kind stands in the category column instead of a badge.
    badge: !plainKinds.has(entry.kind) && entry.categories.length > 0 ? entryKinds[entry.kind].label : undefined,
    variant: "outline" as const,
    account: entry.accounts.join(" → "),
    unpaid: false,
  };
}

function EntryLine({ entry, showDate, showPayee = true }: { entry: EntryRow; showDate: boolean; showPayee?: boolean }) {
  const format = use(getFormat());
  const payee = showPayee && entry.counterparty;
  const category = entry.categories.length > 0 ? entry.categories.join(", ") : entryKinds[entry.kind].label;
  const { badge, variant, account, unpaid } = rowLabels(entry, format);
  return (
    <RowLink href={`/transactions/${entry.id}`} className="flex items-center gap-3 rounded-none px-2 py-2.5 sm:gap-4 sm:px-3">
      <PayeeAvatar name={entry.counterparty || entry.description} className="size-8 text-xs" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">{entry.description}</span>
          {badge && (
            <Badge variant={variant} className="shrink-0 @max-2xl:hidden">
              {badge}
            </Badge>
          )}
          {entry.files > 0 && (
            <Paperclip
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-label={`${entry.files} attachment${entry.files === 1 ? "" : "s"}`}
            />
          )}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {showDate && <span className="shrink-0 whitespace-nowrap">{format.date(entry.date)}</span>}
          {/* Narrow lists always show the category after the date; wider ones only a payee or tags. */}
          {showDate && (
            <span aria-hidden="true" className={cn(!payee && entry.tags.length === 0 && "@2xl:hidden")}>
              ·
            </span>
          )}
          {/* Narrow lists have no category column (nor a badge): they go here instead. */}
          <span className="truncate @2xl:hidden">
            {[payee, entry.kind === "transfer" ? `To ${entry.accounts.at(-1)}` : [entry.icon, category].filter(Boolean).join(" "), unpaid && "Unpaid"].filter(Boolean).join(" · ")}
          </span>
          {payee && <span className="truncate @max-2xl:hidden">{payee}</span>}
          {entry.tags.length > 0 && (
            <span className="flex min-w-0 items-center gap-1 @max-2xl:hidden">
              {entry.tags.map((tag) => (
                <TagChip key={tag.id} name={tag.name} color={tag.color} className="px-1.5 py-0 text-[11px]" />
              ))}
            </span>
          )}
        </span>
      </span>
      <span className="flex w-44 shrink-0 items-center gap-2 text-sm @max-2xl:hidden">
        <span aria-hidden="true" className="w-5 shrink-0 text-center">
          {entry.icon ?? "🔁"}
        </span>
        <span className="truncate">{category}</span>
      </span>
      <span title={account} className="w-56 shrink-0 truncate text-sm text-muted-foreground @max-3xl:hidden @5xl:w-72">{account}</span>
      {/* A minimum, not a width: a long amount pushes the name aside rather than run under it. */}
      <EntryAmount entry={entry} className="shrink-0 text-sm @2xl:min-w-28" />
    </RowLink>
  );
}

/**
 * Transactions as rows: payee mark, description with payee and tags, category, account and
 * amount (columns drop away when the list is narrow). `groupByDate` puts them under day headings, the
 * way a statement reads; otherwise each row shows its date when `showDate` is on.
 */
export function EntryList({
  entries,
  showDate = true,
  showPayee,
  groupByDate = false,
  dayTotals,
  selectable = false,
}: {
  entries: EntryRow[];
  showDate?: boolean;
  /** Off on a payee's own page, where every row would repeat the name. */
  showPayee?: boolean;
  groupByDate?: boolean;
  /** With `groupByDate`: each day's income less spending, shown beside its heading. */
  dayTotals?: { currency: string; byDay: Map<string, bigint> };
  /** Rows can be ticked; the list then sits in a `<SelectionProvider>`. */
  selectable?: boolean;
}) {
  const format = use(getFormat());
  if (!groupByDate) {
    return (
      <ul className="@container divide-y divide-border">
        {entries.map((entry) => (
          <li key={entry.id}>
            <EntryLine entry={entry} showDate={showDate} showPayee={showPayee} />
          </li>
        ))}
      </ul>
    );
  }

  const days: { date: string; entries: EntryRow[] }[] = [];
  for (const entry of entries) {
    const last = days.at(-1);
    if (last?.date === entry.date) last.entries.push(entry);
    else days.push({ date: entry.date, entries: [entry] });
  }
  return (
    <div className="@container flex flex-col">
      {days.map((day) => (
        <Fragment key={day.date}>
          <div className="flex items-baseline justify-between gap-3 border-b border-border bg-muted/60 px-3 py-1.5 text-xs font-medium text-muted-foreground first:rounded-t-lg sm:px-4">
            <h3>
              {formatWeekday(day.date)}, {format.date(day.date)}
            </h3>
            {dayTotals && Boolean(dayTotals.byDay.get(day.date)) && (
              <Money value={dayTotals.byDay.get(day.date)!} currency={dayTotals.currency} sign="exceptZero" tone="flow" />
            )}
          </div>
          <ul className="divide-y divide-border border-b border-border last:border-b-0">
            {day.entries.map((entry) => (
              <li key={entry.id} className="flex items-center">
                {selectable && <SelectBox id={entry.id} label={`${entry.description}, ${format.date(entry.date)}`} />}
                <div className="min-w-0 flex-1">
                  <EntryLine entry={entry} showDate={false} />
                </div>
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
    </div>
  );
}
