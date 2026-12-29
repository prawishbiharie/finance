"use client";

import { ListFilter } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { addMonths, monthRange, toDate, toIso, type IsoDate } from "@/lib/dates";

/* What the Filters button of a list's page header opens: its fields, applied together. */

export type FilterOption = { value: string; label: string };
/** The option of a filter that is off. */
export const ALL = "";

/** "Filters" button with a count, opening a form. Every opening starts from the filters in the URL. */
export function FiltersButton<T>({
  title,
  count,
  filters,
  onApply,
  onClear,
  children,
}: {
  title: string;
  count: number;
  filters: T;
  onApply: (filters: T) => void;
  onClear: () => void;
  children: (draft: T, set: (patch: Partial<T>) => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(filters);
        setOpen(next);
      }}
    >
      <PopoverTrigger render={<Button variant="outline" className="max-sm:px-2.5" />}>
        <ListFilter className="size-4" />
        <span className="max-sm:sr-only">Filters</span>
        {count > 0 && (
          <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
            {count}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setOpen(false);
            onApply(draft);
          }}
        >
          <div className="flex flex-col gap-4 p-4">
            <PopoverTitle>{title}</PopoverTitle>
            {children(draft, (patch) => setDraft((current) => ({ ...current, ...patch })))}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setOpen(false);
                onClear();
              }}
              disabled={count === 0}
            >
              Clear filters
            </Button>
            <Button type="submit" size="sm">
              Apply
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

export function FilterSelect({
  id,
  label,
  value,
  onChange,
  groups,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  groups: { label?: string; items: FilterOption[] }[];
}) {
  const items = groups.flatMap((group) => group.items);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select items={items} value={value} onValueChange={(next) => onChange((next as string | null) ?? ALL)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {groups.map((group, index) =>
            group.label ? (
              <SelectGroup key={group.label}>
                <SelectGroupLabel>{group.label}</SelectGroupLabel>
                {group.items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            ) : (
              group.items.map((item) => (
                <SelectItem key={`${index}-${item.value}`} value={item.value}>
                  {item.label}
                </SelectItem>
              ))
            ),
          )}
        </SelectContent>
      </Select>
    </div>
  );
}

type Period = { from?: IsoDate; to?: IsoDate };

/** A period: the usual ones as buttons, any other by its first and last day. */
export function PeriodFilter({ from, to, onChange, today }: Period & { onChange: (period: Period) => void; today: IsoDate }) {
  const month = monthRange(today);
  const last = monthRange(addMonths(month.start, -1));
  const year = today.slice(0, 4);
  const periods = [
    { label: "All time", from: undefined, to: undefined },
    { label: "This month", from: month.start, to: month.end },
    { label: "Last month", from: last.start, to: last.end },
    { label: "This year", from: `${year}-01-01`, to: `${year}-12-31` },
  ];
  return (
    <>
      <div role="group" aria-label="Period" className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Period</span>
        <div className="grid grid-cols-2 gap-2">
          {periods.map((period) => (
            <Button
              key={period.label}
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={from === period.from && to === period.to}
              className="aria-pressed:border-primary aria-pressed:bg-primary/10"
              onClick={() => onChange({ from: period.from, to: period.to })}
            >
              {period.label}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {(["from", "to"] as const).map((key) => (
          <div key={key} className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{key === "from" ? "From" : "To"}</span>
            <DatePicker
              label={key === "from" ? "From" : "To"}
              placeholder="Any date"
              value={toDate(key === "from" ? from : to)}
              onChange={(date) => onChange({ [key]: toIso(date) || undefined })}
              min={key === "to" && from ? toDate(from) : undefined}
              max={key === "from" && to ? toDate(to) : undefined}
              className="min-w-0"
              clearable
            />
          </div>
        ))}
      </div>
    </>
  );
}
