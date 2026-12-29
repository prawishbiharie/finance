"use client";

import { CalendarIcon } from "lucide-react";
import { useState } from "react";

import { useFormat } from "@/components/format";
import { toIso } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Calendar } from "./calendar";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

/** Single-date picker: a button that opens a calendar popover. */
export function DatePicker({
  value,
  onChange,
  label,
  placeholder = "Pick a date",
  invalid,
  disabled,
  min,
  max,
  className,
  clearable,
}: {
  value?: Date;
  onChange?: (date: Date | undefined) => void;
  /** Field label; names the trigger for screen readers ("Due date: Dec 20, 2026"). */
  label?: string;
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  /** Earliest day that can be picked; the days before it are greyed out. */
  min?: Date;
  /** Latest day that can be picked. */
  max?: Date;
  className?: string;
  /** Offers "Clear date" under the calendar, where the date is optional. */
  clearable?: boolean;
}) {
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const chosen = value && format.date(toIso(value));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        render={
          <Button
            variant="outline"
            aria-invalid={invalid || undefined}
            aria-label={label ? `${label}: ${chosen ?? placeholder}` : undefined}
            className={cn(
              "w-full min-w-48 justify-start font-normal pointer-coarse:text-base",
              !value && "text-muted-foreground",
              invalid && "border-destructive",
              className,
            )}
          />
        }
      >
        <CalendarIcon className="size-4" />
        {chosen ?? placeholder}
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-auto p-0">
        <Calendar
          mode="single"
          selected={value}
          defaultMonth={value ?? min}
          disabled={[...(min ? [{ before: min }] : []), ...(max ? [{ after: max }] : [])]}
          startMonth={min}
          onSelect={(date) => {
            onChange?.(date);
            setOpen(false);
          }}
        />
        {clearable && value && (
          <div className="border-t border-border p-2">
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                onChange?.(undefined);
                setOpen(false);
              }}
            >
              Clear date
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
