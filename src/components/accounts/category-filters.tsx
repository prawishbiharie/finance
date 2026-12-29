"use client";

import { useRouter } from "next/navigation";

import { FiltersButton } from "@/components/filters";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

/** "Filters" in the Categories header: whether archived ones are listed. */
export function CategoryFilterButton({ archived }: { archived: boolean }) {
  const router = useRouter();
  const go = (next: boolean) => router.push(next ? "/categories?archived=1" : "/categories", { scroll: false });
  return (
    <FiltersButton title="Filter categories" count={archived ? 1 : 0} filters={{ archived }} onApply={(next) => go(next.archived)} onClear={() => go(false)}>
      {(draft, set) => (
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="filter-archived">Show archived</Label>
          <Switch id="filter-archived" checked={draft.archived} onCheckedChange={(checked) => set({ archived: checked })} />
        </div>
      )}
    </FiltersButton>
  );
}
