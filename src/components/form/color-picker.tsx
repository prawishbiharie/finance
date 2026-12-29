"use client";

import { Radio } from "@base-ui/react/radio";
import { useId } from "react";

import { RadioGroup } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

/** One of a fixed set of colours, as a row of dots. A radio group: arrow keys move through them. */
export function ColorPicker<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: { value: T; label: string; dot: string }[];
  value: T;
  onChange: (value: T) => void;
  /** How many go on a line, e.g. "grid-cols-6". */
  className?: string;
}) {
  const label = useId();
  return (
    <div className="flex flex-col gap-2">
      <span id={label} className="text-sm font-medium">
        Colour
      </span>
      <RadioGroup aria-labelledby={label} value={value} onValueChange={(next) => onChange(next as T)} className={cn("grid justify-items-center gap-1", className)}>
        {options.map((option) => (
          <Radio.Root
            key={option.value}
            value={option.value}
            aria-label={option.label}
            title={option.label}
            className="flex size-8 cursor-pointer items-center justify-center rounded-full outline-none ring-offset-2 ring-offset-popover transition-shadow focus-visible:ring-2 focus-visible:ring-ring data-checked:ring-2 data-checked:ring-foreground"
          >
            <span className={cn("size-6 rounded-full", option.dot)} />
          </Radio.Root>
        ))}
      </RadioGroup>
    </div>
  );
}
