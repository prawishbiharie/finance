"use client";

import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { toDate, toIso } from "@/lib/dates";
import { cn } from "@/lib/utils";

/** The header's period filter: the usual ranges as links, or two dates of your own. */
export function PeriodButton({
  current,
  presets,
  from,
  to,
  hidden,
}: {
  /** What the button says. */
  current: string;
  presets: { href: string; label: string; active: boolean }[];
  from: string;
  to: string;
  /** The other choices on the page, kept when custom dates are applied. */
  hidden: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const [dates, setDates] = useState({ from, to });
  // The page's period changed (a preset, another link): start from it again.
  const [shown, setShown] = useState(`${from}:${to}`);
  if (shown !== `${from}:${to}`) {
    setShown(`${from}:${to}`);
    setDates({ from, to });
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="outline" />}>
        <CalendarDays className="size-4" />
        {current}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <div className="flex flex-col gap-3 p-4">
          <PopoverTitle>Period</PopoverTitle>
          <ul className="grid grid-cols-2 gap-1">
            {presets.map((preset) => (
              <li key={preset.label}>
                <Link
                  href={preset.href}
                  onClick={() => setOpen(false)}
                  aria-current={preset.active ? "true" : undefined}
                  className={cn(
                    "block rounded-md px-3 py-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                    preset.active && "bg-nav-active font-medium",
                  )}
                >
                  {preset.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <form action="/reports" className="flex flex-col gap-3 border-t border-border p-4">
          {Object.entries(hidden).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <div className="flex flex-col gap-2">
            {(["from", "to"] as const).map((key) => (
              <div key={key}>
                <input type="hidden" name={key} value={dates[key]} />
                <DatePicker
                  label={key === "from" ? "From" : "To"}
                  value={toDate(dates[key])}
                  onChange={(date) => date && setDates((current) => ({ ...current, [key]: toIso(date) }))}
                />
              </div>
            ))}
          </div>
          <Button type="submit" size="sm">
            Apply dates
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
