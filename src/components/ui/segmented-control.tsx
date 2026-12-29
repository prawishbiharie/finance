"use client";

import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";

import { cn } from "@/lib/utils";
import { focusRing, segmentedItem, segmentedTrack } from "./styles";

/**
 * Pick one of a few ways to show the same thing ("Totals" / "Percent"). Looks like the tabs; use
 * tabs when each option has its own panel, and `SegmentedNav` when each option is a page.
 */
export function SegmentedControl<T extends string>({
  label,
  items,
  value,
  onValueChange,
  className,
}: {
  /** What the options choose, for screen readers ("Show as"). */
  label: string;
  items: { value: T; label: React.ReactNode }[];
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      // A pressed option stays pressed: clicking it again would leave nothing chosen.
      onValueChange={(values) => values[0] && onValueChange(values[0] as T)}
      className={cn(segmentedTrack, className)}
    >
      {items.map((item) => (
        <Toggle
          key={item.value}
          value={item.value}
          className={cn(segmentedItem, "data-pressed:bg-background data-pressed:text-foreground data-pressed:shadow-sm", focusRing)}
        >
          {item.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
