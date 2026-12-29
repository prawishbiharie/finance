"use client";

import { useRouter } from "next/navigation";

import { FilterSelect, FiltersButton, type FilterOption } from "@/components/filters";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ranges, rangeOptions, type RangeKey } from "@/lib/ranges";

export type AccountFilters = { view: string; range: RangeKey; archived: boolean };

const defaults: AccountFilters = { view: "net", range: "1m", archived: false };

/** This page with these choices; the usual ones stay out of the address. */
export function accountsHref({ view, range, archived }: AccountFilters) {
  const search = new URLSearchParams();
  if (range !== defaults.range) search.set("range", range);
  if (view !== defaults.view) search.set("view", view);
  if (archived) search.set("archived", "1");
  const query = search.toString();
  return query ? `/accounts?${query}` : "/accounts";
}

/** "Filters" in the Accounts header: what the chart shows, over which time, and archived accounts. */
export function AccountFilterButton({ filters, views }: { filters: AccountFilters; views: FilterOption[] }) {
  const router = useRouter();
  const go = (next: AccountFilters) => router.push(accountsHref(next), { scroll: false });
  return (
    <FiltersButton
      title="Filter accounts"
      count={(Object.keys(defaults) as (keyof AccountFilters)[]).filter((key) => filters[key] !== defaults[key]).length}
      filters={filters}
      onApply={go}
      onClear={() => go(defaults)}
    >
      {(draft, set) => (
        <>
          <FilterSelect id="filter-view" label="Chart" value={draft.view} onChange={(view) => set({ view })} groups={[{ items: views }]} />
          <FilterSelect
            id="filter-range"
            label="Period"
            value={draft.range}
            onChange={(range) => set({ range: range in ranges ? (range as RangeKey) : defaults.range })}
            groups={[{ items: rangeOptions(() => "") }]}
          />
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="filter-archived">Show archived</Label>
            <Switch id="filter-archived" checked={draft.archived} onCheckedChange={(archived) => set({ archived })} />
          </div>
        </>
      )}
    </FiltersButton>
  );
}
