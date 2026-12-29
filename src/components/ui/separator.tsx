"use client";

import { Separator as BaseSeparator } from "@base-ui/react/separator";

import { cn, type UIProps } from "@/lib/utils";

export function Separator({
  className,
  ...props
}: UIProps<typeof BaseSeparator>) {
  return (
    <BaseSeparator
      className={cn(
        "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px",
        className,
      )}
      {...props}
    />
  );
}
