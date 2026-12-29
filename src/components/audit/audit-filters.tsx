"use client";

import { Download, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { ALL, FilterSelect, FiltersButton, PeriodFilter, type FilterOption } from "@/components/filters";
import { HeaderSearch } from "@/components/header-search";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuLinkItem, MenuTrigger } from "@/components/ui/menu";
import { auditKinds, auditSubjects } from "@/lib/audit";
import { auditFilterCount, auditHref, type AuditFilterParams } from "@/lib/audit-filters";
import type { IsoDate } from "@/lib/dates";

const kinds: FilterOption[] = [{ value: ALL, label: "All actions" }, ...Object.entries(auditKinds).map(([value, label]) => ({ value, label }))];
const subjects: FilterOption[] = [{ value: ALL, label: "Everything" }, ...Object.entries(auditSubjects).map(([value, { label }]) => ({ value, label }))];

export function AuditSearch({ filters }: { filters: AuditFilterParams }) {
  const href = useCallback((q?: string) => auditHref({ ...filters, q }), [filters]);
  return <HeaderSearch q={filters.q} label="Search the log" href={href} />;
}

export function AuditFilterButton({ filters, people, today }: { filters: AuditFilterParams; people: FilterOption[]; today: IsoDate }) {
  const router = useRouter();
  return (
    <FiltersButton
      title="Filter the log"
      count={auditFilterCount(filters)}
      filters={filters}
      onApply={(next) => router.push(auditHref(next))}
      onClear={() => router.push(auditHref({ q: filters.q, item: filters.item }))}
    >
      {(draft, set) => (
        <>
          <FilterSelect
            id="filter-action"
            label="Action"
            value={draft.action ?? ALL}
            onChange={(value) => set({ action: (value || undefined) as AuditFilterParams["action"] })}
            groups={[{ items: kinds }]}
          />
          <FilterSelect
            id="filter-type"
            label="About"
            value={draft.type ?? ALL}
            onChange={(value) => set({ type: (value || undefined) as AuditFilterParams["type"] })}
            groups={[{ items: subjects }]}
          />
          <FilterSelect
            id="filter-who"
            label="Person"
            value={draft.who ?? ALL}
            onChange={(value) => set({ who: value || undefined })}
            groups={[{ items: [{ value: ALL, label: "Everyone" }, ...people] }]}
          />
          <PeriodFilter from={draft.from} to={draft.to} onChange={set} today={today} />
        </>
      )}
    </FiltersButton>
  );
}

/** Downloads what the page shows: the filters in the URL count. */
export function AuditDownloadMenu({ href }: { href: string }) {
  const excel = `${href}${href.includes("?") ? "&" : "?"}format=xlsx`;
  return (
    <Menu>
      <MenuTrigger render={<Button variant="outline" size="icon" aria-label="Download the log" title="Download the log" />}>
        <MoreHorizontal className="size-4" />
      </MenuTrigger>
      <MenuContent align="end">
        <MenuLinkItem closeOnClick render={<a href={href} download />}>
          <Download className="size-4" /> Download as CSV
        </MenuLinkItem>
        <MenuLinkItem closeOnClick render={<a href={excel} download />}>
          <Download className="size-4" /> Download as Excel
        </MenuLinkItem>
      </MenuContent>
    </Menu>
  );
}
