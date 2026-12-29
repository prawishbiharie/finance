"use client";

import { Toolbar as BaseToolbar } from "@base-ui/react/toolbar";

import { cn, type UIProps } from "@/lib/utils";
import { focusRing } from "./styles";

export function Toolbar({
  className,
  ...props
}: UIProps<typeof BaseToolbar.Root>) {
  return (
    <BaseToolbar.Root
      className={cn(
        "inline-flex items-center gap-1 rounded-lg border border-border bg-background p-1",
        className,
      )}
      {...props}
    />
  );
}

export function ToolbarButton({
  className,
  ...props
}: UIProps<typeof BaseToolbar.Button>) {
  return (
    <BaseToolbar.Button
      className={cn(
        "inline-flex h-8 items-center justify-center gap-2 rounded-md px-2.5 text-sm font-medium transition-colors hover:bg-accent data-pressed:bg-accent data-disabled:opacity-50",
        focusRing,
        className,
      )}
      {...props}
    />
  );
}

export function ToolbarLink({
  className,
  ...props
}: UIProps<typeof BaseToolbar.Link>) {
  return (
    <BaseToolbar.Link
      className={cn("inline-flex h-8 items-center rounded-md px-2.5 text-sm hover:bg-accent", focusRing, className)}
      {...props}
    />
  );
}

export function ToolbarInput({
  className,
  ...props
}: UIProps<typeof BaseToolbar.Input>) {
  return (
    <BaseToolbar.Input
      className={cn("h-8 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
      {...props}
    />
  );
}

export function ToolbarSeparator({
  className,
  ...props
}: UIProps<typeof BaseToolbar.Separator>) {
  return (
    <BaseToolbar.Separator className={cn("mx-1 h-5 w-px bg-border", className)} {...props} />
  );
}

export const ToolbarGroup = BaseToolbar.Group;
