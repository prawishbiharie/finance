"use client";

import { Switch as BaseSwitch } from "@base-ui/react/switch";

import { cn, type UIProps } from "@/lib/utils";
import { focusRing } from "./styles";

export function Switch({ className, ...props }: UIProps<typeof BaseSwitch.Root>) {
  return (
    <BaseSwitch.Root
      className={cn(
        "relative inline-flex h-6 w-10 shrink-0 cursor-pointer items-center rounded-full bg-input p-0.5 transition-colors data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50",
        focusRing,
        className,
      )}
      {...props}
    >
      <BaseSwitch.Thumb className="block size-5 rounded-full bg-background shadow-sm transition-transform data-checked:translate-x-4 data-checked:bg-primary-foreground" />
    </BaseSwitch.Root>
  );
}
