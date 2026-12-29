"use client";

import { ALL, FilterSelect, FiltersButton } from "@/components/filters";
import { useListControls } from "@/components/list-controls";
import { payeeKinds } from "@/lib/payees";

/** For payees nobody gave a type. */
export const NO_KIND = "none";

const kindItems = [
  { value: ALL, label: "All types" },
  ...Object.entries(payeeKinds).map(([value, label]) => ({ value, label })),
  { value: NO_KIND, label: "Not set" },
];

/** "Filters" in the Payees header: by type. */
export function PayeeFilterButton() {
  const { filter, setFilter } = useListControls();
  return (
    <FiltersButton title="Filter payees" count={filter ? 1 : 0} filters={{ kind: filter }} onApply={({ kind }) => setFilter(kind)} onClear={() => setFilter(ALL)}>
      {(draft, set) => (
        <FilterSelect id="filter-kind" label="Type" value={draft.kind} onChange={(kind) => set({ kind })} groups={[{ items: kindItems }]} />
      )}
    </FiltersButton>
  );
}
