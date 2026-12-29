"use client";

import { Select as BaseSelect } from "@base-ui/react/select";

import { cn, type UIProps } from "@/lib/utils";
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from "./icons";
import { fieldBase, focusRing, itemBase, popupBase, positionerBase } from "./styles";

export const Select = BaseSelect.Root;
export const SelectGroup = BaseSelect.Group;

export function SelectLabel({
  className,
  ...props
}: UIProps<typeof BaseSelect.Label>) {
  return (
    <BaseSelect.Label className={cn("text-sm font-medium", className)} {...props} />
  );
}

export function SelectTrigger({
  className,
  children,
  ...props
}: UIProps<typeof BaseSelect.Trigger>) {
  return (
    <BaseSelect.Trigger
      className={cn(
        fieldBase,
        "flex h-9 min-w-40 cursor-pointer items-center justify-between gap-2 text-left",
        focusRing,
        className,
      )}
      {...props}
    >
      {children}
      <BaseSelect.Icon className="text-muted-foreground">
        <ChevronDownIcon />
      </BaseSelect.Icon>
    </BaseSelect.Trigger>
  );
}

export function SelectValue({
  className,
  ...props
}: UIProps<typeof BaseSelect.Value>) {
  return (
    <BaseSelect.Value
      className={cn("truncate data-placeholder:text-muted-foreground", className)}
      {...props}
    />
  );
}

export function SelectContent({
  className,
  children,
  sideOffset = 6,
  ...props
}: UIProps<typeof BaseSelect.Popup> & { sideOffset?: number }) {
  return (
    <BaseSelect.Portal>
      <BaseSelect.Positioner
        sideOffset={sideOffset}
        alignItemWithTrigger={false}
        className={positionerBase}
      >
        <BaseSelect.Popup
          className={cn(popupBase, "min-w-(--anchor-width) p-1", className)}
          {...props}
        >
          <BaseSelect.ScrollUpArrow className="flex justify-center py-1 text-muted-foreground">
            <ChevronUpIcon />
          </BaseSelect.ScrollUpArrow>
          <BaseSelect.List className="max-h-72 overflow-y-auto">{children}</BaseSelect.List>
          <BaseSelect.ScrollDownArrow className="flex justify-center py-1 text-muted-foreground">
            <ChevronDownIcon />
          </BaseSelect.ScrollDownArrow>
        </BaseSelect.Popup>
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  );
}

/** Without the emoji before a category's name, so typing "Sal" finds "💵 Salary". */
const typed = (text: string) => text.replace(/^[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f]+\s*/u, "") || text;

export function SelectItem({
  className,
  children,
  ...props
}: UIProps<typeof BaseSelect.Item>) {
  return (
    <BaseSelect.Item className={cn(itemBase, "pr-8", className)} label={typeof children === "string" ? typed(children) : undefined} {...props}>
      <BaseSelect.ItemText>{children}</BaseSelect.ItemText>
      <BaseSelect.ItemIndicator className="absolute right-2 flex text-xs">
        <CheckIcon />
      </BaseSelect.ItemIndicator>
    </BaseSelect.Item>
  );
}

export function SelectGroupLabel({
  className,
  ...props
}: UIProps<typeof BaseSelect.GroupLabel>) {
  return (
    <BaseSelect.GroupLabel
      className={cn("px-2 py-1.5 text-xs font-medium text-muted-foreground", className)}
      {...props}
    />
  );
}

export function SelectSeparator({
  className,
  ...props
}: UIProps<typeof BaseSelect.Separator>) {
  return (
    <BaseSelect.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...props} />
  );
}
