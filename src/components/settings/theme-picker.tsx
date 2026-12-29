"use client";

import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

const options = [
  { value: "light", label: "Light", schemes: ["light"] },
  { value: "dark", label: "Dark", schemes: ["dark"] },
  { value: "system", label: "System", schemes: ["light", "dark"] },
] as const;

/** A simple drawing of the app in one theme: a window with its sidebar, a title and a chart area. */
function Skeleton({ scheme }: { scheme: "light" | "dark" }) {
  return (
    <span className={cn(scheme, "block size-full bg-canvas pt-2 pl-2")}>
      <span className="flex size-full overflow-hidden rounded-tl-md border-t border-l border-border bg-background">
        <span className="flex w-[30%] shrink-0 flex-col gap-1 border-r border-border p-1.5">
          {["w-full", "w-3/4", "w-5/6"].map((width) => (
            <span key={width} className={cn("h-1 rounded-full bg-muted-foreground/20", width)} />
          ))}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1.5 p-1.5">
          <span className="h-1.5 w-1/2 rounded-full bg-muted-foreground/45" />
          <span className="flex-1 rounded-sm bg-muted" />
        </span>
      </span>
    </span>
  );
}

/** Light, dark or following the device, each shown as the app would look. */
export function ThemePicker({ value, onChange }: { value: string | undefined; onChange: (theme: string) => void }) {
  return (
    <fieldset className="grid max-w-md grid-cols-3 gap-4">
      <legend className="sr-only">Visual appearance</legend>
      {options.map((option) => (
        <label key={option.value} className="group flex cursor-pointer flex-col items-center gap-2">
          <input type="radio" name="theme" value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} className="peer sr-only" />
          <span
            aria-hidden="true"
            className="relative block aspect-[3/2] w-full overflow-hidden rounded-lg ring-1 ring-border transition-shadow group-hover:ring-primary/50 peer-checked:ring-2 peer-checked:ring-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ring"
          >
            {option.schemes.map((scheme, index) => (
              // With two, the second covers the right half: one drawing, split down the middle.
              <span key={scheme} className={cn("absolute inset-0", index === 1 && "[clip-path:inset(0_0_0_50%)]")}>
                <Skeleton scheme={scheme} />
              </span>
            ))}
            {value === option.value && (
              <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Check className="size-3.5" strokeWidth={3} />
              </span>
            )}
          </span>
          <span className="text-sm text-muted-foreground peer-checked:font-medium peer-checked:text-foreground">{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
