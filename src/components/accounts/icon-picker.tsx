"use client";

import { categoryColor } from "@/components/charts/categorical";
import { categoryColorCount, categoryIcons } from "@/lib/accounts";
import { cn } from "@/lib/utils";

/** The grid of icons a category can have. */
export function IconPicker({ value, onChange }: { value?: string; onChange: (icon: string) => void }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">Icon</legend>
      <div className="flex flex-wrap gap-1">
        {categoryIcons.map((icon) => (
          <button
            key={icon}
            type="button"
            aria-label={`Icon ${icon}`}
            aria-pressed={icon === value}
            onClick={() => onChange(icon)}
            className={cn(
              "flex size-9 items-center justify-center rounded-md text-lg outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
              icon === value && "bg-nav-active ring-1 ring-foreground/40",
            )}
          >
            {icon}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** The colours a category can have in charts. */
export function ColorPicker({
  type,
  value,
  onChange,
}: {
  type: "expense" | "income";
  value?: number;
  onChange: (color: number) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">Chart colour</legend>
      <div className="flex flex-wrap gap-1">
        {Array.from({ length: categoryColorCount[type] }, (_, i) => i + 1).map((slot) => (
          <button
            key={slot}
            type="button"
            aria-label={`Colour ${slot}`}
            aria-pressed={slot === value}
            onClick={() => onChange(slot)}
            className={cn(
              "flex size-9 items-center justify-center rounded-md outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
              slot === value && "bg-nav-active ring-1 ring-foreground/40",
            )}
          >
            <span className={cn("size-5 rounded-full", categoryColor(type, slot).fill)} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}
