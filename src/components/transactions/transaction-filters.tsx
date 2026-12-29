"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { ALL, FilterSelect, FiltersButton, PeriodFilter, type FilterOption } from "@/components/filters";
import { HeaderSearch } from "@/components/header-search";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { IsoDate } from "@/lib/dates";
import { activeFilterCount, transactionsHref, type EntryFilterParams } from "@/lib/entry-filters";
import { entryKinds, listedKinds } from "@/lib/labels";

type PayeeOption = FilterOption & { entries: number };

export type FilterOptions = {
  accounts: FilterOption[];
  categories: FilterOption[];
  tags: FilterOption[];
  payees: PayeeOption[];
};

const kindItems: FilterOption[] = [
  { value: ALL, label: "All types" },
  ...listedKinds.map((kind) => ({ value: kind, label: entryKinds[kind].label })),
];

export function TransactionSearch({ filters }: { filters: EntryFilterParams }) {
  const href = useCallback((q?: string) => transactionsHref({ ...filters, q }), [filters]);
  return <HeaderSearch q={filters.q} label="Search transactions" href={href} />;
}

/** Type-to-search payee picker: there can be hundreds, too many for a plain list. */
function PayeeFilter({ value, onChange, payees }: { value?: string; onChange: (payee?: string) => void; payees: PayeeOption[] }) {
  // A payee from the URL that no transaction uses any more (renamed since) still shows as chosen.
  const items = value && !payees.some((p) => p.value === value) ? [{ value, label: value, entries: 0 }, ...payees] : payees;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="filter-payee">Payee</Label>
      <Combobox
        items={items}
        value={items.find((item) => item.value === value) ?? null}
        onValueChange={(item: PayeeOption | null) => onChange(item?.value)}
        autoHighlight
      >
        <ComboboxInput id="filter-payee" placeholder="Any payee" wrapperClassName="min-w-0" />
        <ComboboxContent>
          <ComboboxEmpty>No payee found.</ComboboxEmpty>
          <ComboboxList>
            {(item: PayeeOption) => (
              <ComboboxItem key={item.value} value={item}>
                <span className="truncate">{item.label}</span>
                {item.entries > 0 && (
                  <span className="ml-auto pl-3 text-xs text-muted-foreground tabular-nums">{item.entries}</span>
                )}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}

/** "Filters" button with a count, opening type, account, payee, tag, date and receipt filters. */
export function TransactionFilterButton({ filters, options, today }: { filters: EntryFilterParams; options: FilterOptions; today: IsoDate }) {
  const router = useRouter();
  return (
    <FiltersButton
      title="Filter transactions"
      count={activeFilterCount(filters)}
      filters={filters}
      onApply={(next) => router.push(transactionsHref(next))}
      onClear={() => router.push(transactionsHref({ q: filters.q }))}
    >
      {(draft, set) => (
        <>
          <FilterSelect
            id="filter-type"
            label="Type"
            value={draft.kind ?? ALL}
            onChange={(value) => set({ kind: (value || undefined) as EntryFilterParams["kind"] })}
            groups={[{ items: kindItems }]}
          />
          <FilterSelect
            id="filter-account"
            label="Account or category"
            value={draft.accountId ?? ALL}
            onChange={(value) => set({ accountId: value || undefined })}
            groups={[
              { items: [{ value: ALL, label: "All accounts and categories" }] },
              { label: "Accounts", items: options.accounts },
              { label: "Categories", items: options.categories },
            ]}
          />
          {(options.payees.length > 0 || draft.payee) && (
            <PayeeFilter value={draft.payee} onChange={(payee) => set({ payee })} payees={options.payees} />
          )}
          {options.tags.length > 0 && (
            <FilterSelect
              id="filter-tag"
              label="Tag"
              value={draft.tagId ?? ALL}
              onChange={(value) => set({ tagId: value || undefined })}
              groups={[{ items: [{ value: ALL, label: "Any tag" }, ...options.tags] }]}
            />
          )}
          <PeriodFilter from={draft.from} to={draft.to} onChange={set} today={today} />
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="filter-receipts">With receipts only</Label>
            <Switch
              id="filter-receipts"
              checked={Boolean(draft.receipts)}
              onCheckedChange={(checked) => set({ receipts: checked || undefined })}
            />
          </div>
        </>
      )}
    </FiltersButton>
  );
}
