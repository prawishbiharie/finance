"use client";

import { ListboxPreview as BaseListbox } from "@base-ui/react/listbox";

import { cn, type UIProps } from "@/lib/utils";
import { CheckIcon } from "./icons";
import { itemBase } from "./styles";

export const Listbox = BaseListbox.Root;
export const ListboxGroup = BaseListbox.Group;

export function ListboxLabel({
  className,
  ...props
}: UIProps<typeof BaseListbox.Label>) {
  return (
    <BaseListbox.Label className={cn("text-sm font-medium", className)} {...props} />
  );
}

export function ListboxList({
  className,
  ...props
}: UIProps<typeof BaseListbox.List>) {
  return (
    <BaseListbox.List
      className={cn(
        "max-h-64 w-64 overflow-y-auto rounded-lg border border-border bg-background p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      {...props}
    />
  );
}

export function ListboxItem({
  className,
  children,
  ...props
}: UIProps<typeof BaseListbox.Item>) {
  return (
    <BaseListbox.Item className={cn(itemBase, "justify-between data-selected:font-medium", className)} {...props}>
      {children}
      <BaseListbox.ItemIndicator className="flex text-xs">
        <CheckIcon />
      </BaseListbox.ItemIndicator>
    </BaseListbox.Item>
  );
}

export function ListboxGroupLabel({
  className,
  ...props
}: UIProps<typeof BaseListbox.GroupLabel>) {
  return (
    <BaseListbox.GroupLabel
      className={cn("px-2 py-1.5 text-xs font-medium text-muted-foreground", className)}
      {...props}
    />
  );
}
