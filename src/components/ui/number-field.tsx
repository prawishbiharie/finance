"use client";

import { NumberField as BaseNumberField } from "@base-ui/react/number-field";

import { cn, type UIProps } from "@/lib/utils";
import { MinusIcon, PlusIcon } from "./icons";

const stepper =
  "flex h-9 w-9 items-center justify-center bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-50 data-disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function NumberField({
  className,
  ...props
}: UIProps<typeof BaseNumberField.Root>) {
  return (
    <BaseNumberField.Root
      className={cn("flex flex-col items-start gap-1.5", className)}
      {...props}
    >
      <BaseNumberField.Group className="flex h-9 items-stretch overflow-hidden rounded-md border border-input shadow-xs">
        <BaseNumberField.Decrement className={cn(stepper, "border-r border-input")}>
          <MinusIcon />
        </BaseNumberField.Decrement>
        <BaseNumberField.Input className="w-20 bg-transparent px-2 text-center text-sm tabular-nums outline-none" />
        <BaseNumberField.Increment className={cn(stepper, "border-l border-input")}>
          <PlusIcon />
        </BaseNumberField.Increment>
      </BaseNumberField.Group>
    </BaseNumberField.Root>
  );
}
