"use client";

import { Toggle as BaseToggle } from "@base-ui/react/toggle";
import { ToggleGroup as BaseToggleGroup } from "@base-ui/react/toggle-group";

import { cn, type UIProps } from "@/lib/utils";
import { focusRing } from "./styles";

export function Toggle({ className, ...props }: UIProps<typeof BaseToggle>) {
  return (
    <BaseToggle
      className={cn(
        "inline-flex h-9 min-w-9 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium transition-colors hover:bg-accent data-pressed:bg-accent data-pressed:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50",
        focusRing,
        className,
      )}
      {...props}
    />
  );
}

export function ToggleGroup({
  className,
  ...props
}: UIProps<typeof BaseToggleGroup>) {
  return (
    <BaseToggleGroup
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-border p-1",
        className,
      )}
      {...props}
    />
  );
}
