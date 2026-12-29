"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { focusRing } from "./styles";

export type ChoiceCardItem<T extends string> = {
  value: T;
  label: string;
  icon?: LucideIcon;
  /** A line under the label; the cards then align their text to the left. */
  description?: string;
};

/**
 * A radio group drawn as bordered tiles, for a few options worth seeing side by side (a
 * transaction's type, how a goal is tracked). Arrow keys move between them, as in any radio
 * group. Lay the tiles out with `className` ("grid grid-cols-2 gap-2").
 */
export function ChoiceCards<T extends string>({
  label,
  items,
  value,
  onValueChange,
  className,
}: {
  /** Names the group for screen readers. */
  label: string;
  items: ChoiceCardItem<T>[];
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
}) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      className={cn("grid gap-2", className)}
    >
      {items.map(({ value: option, label: text, icon: Icon, description }) => (
        <Radio.Root
          key={option}
          value={option}
          className={cn(
            "flex cursor-pointer gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-accent data-checked:border-primary data-checked:bg-accent data-disabled:cursor-not-allowed data-disabled:opacity-50",
            description ? "flex-col items-start gap-0.5 text-left" : "items-center justify-center",
            focusRing,
          )}
        >
          {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
          <span>{text}</span>
          {description && <span className="text-xs font-normal text-muted-foreground">{description}</span>}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
