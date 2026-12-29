"use client";

import { ContextMenu as BaseContextMenu } from "@base-ui/react/context-menu";
import { Menu as BaseMenu } from "@base-ui/react/menu";
import { Menubar as BaseMenubar } from "@base-ui/react/menubar";

import { cn, type UIProps } from "@/lib/utils";
import { CheckIcon, ChevronRightIcon } from "./icons";
import { itemBase, popupBase, positionerBase, type PositionerProps } from "./styles";

const popup = cn(popupBase, "min-w-44 p-1");
const label = "px-2 py-1.5 text-xs font-medium text-muted-foreground";
const separator = "-mx-1 my-1 h-px bg-border";
/** Check mark pinned to the right of an item; only rendered while the item is checked. */
const indicator = "ml-auto flex items-center pl-4 text-sm text-foreground";

/* ------------------------------- Menu ------------------------------- */

export const Menu = BaseMenu.Root;
export const MenuTrigger = BaseMenu.Trigger;
export const MenuGroup = BaseMenu.Group;
export const MenuRadioGroup = BaseMenu.RadioGroup;
export const MenuSubmenu = BaseMenu.SubmenuRoot;

export function MenuContent({
  className,
  side,
  align,
  sideOffset = 6,
  ...props
}: UIProps<typeof BaseMenu.Popup> & PositionerProps) {
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner
        side={side}
        align={align}
        sideOffset={sideOffset}
        className={positionerBase}
      >
        <BaseMenu.Popup className={cn(popup, className)} {...props} />
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}

export function MenuItem({ className, ...props }: UIProps<typeof BaseMenu.Item>) {
  return <BaseMenu.Item className={cn(itemBase, className)} {...props} />;
}

export function MenuLinkItem({
  className,
  ...props
}: UIProps<typeof BaseMenu.LinkItem>) {
  return <BaseMenu.LinkItem className={cn(itemBase, className)} {...props} />;
}

export function MenuCheckboxItem({
  className,
  children,
  ...props
}: UIProps<typeof BaseMenu.CheckboxItem>) {
  return (
    <BaseMenu.CheckboxItem className={cn(itemBase, "data-checked:font-medium", className)} {...props}>
      {children}
      <BaseMenu.CheckboxItemIndicator className={indicator}>
        <CheckIcon />
      </BaseMenu.CheckboxItemIndicator>
    </BaseMenu.CheckboxItem>
  );
}

export function MenuRadioItem({
  className,
  children,
  ...props
}: UIProps<typeof BaseMenu.RadioItem>) {
  return (
    <BaseMenu.RadioItem className={cn(itemBase, "data-checked:font-medium", className)} {...props}>
      {children}
      <BaseMenu.RadioItemIndicator className={indicator}>
        <CheckIcon />
      </BaseMenu.RadioItemIndicator>
    </BaseMenu.RadioItem>
  );
}

export function MenuSubmenuTrigger({
  className,
  children,
  ...props
}: UIProps<typeof BaseMenu.SubmenuTrigger>) {
  return (
    <BaseMenu.SubmenuTrigger
      className={cn(itemBase, "justify-between data-popup-open:bg-accent", className)}
      {...props}
    >
      {children}
      <ChevronRightIcon className="text-muted-foreground" />
    </BaseMenu.SubmenuTrigger>
  );
}

export function MenuGroupLabel({
  className,
  ...props
}: UIProps<typeof BaseMenu.GroupLabel>) {
  return <BaseMenu.GroupLabel className={cn(label, className)} {...props} />;
}

export function MenuSeparator({
  className,
  ...props
}: UIProps<typeof BaseMenu.Separator>) {
  return <BaseMenu.Separator className={cn(separator, className)} {...props} />;
}

/* ----------------------------- Menubar ----------------------------- */

export function Menubar({ className, ...props }: UIProps<typeof BaseMenubar>) {
  return (
    <BaseMenubar
      className={cn(
        "inline-flex items-center gap-1 rounded-lg border border-border bg-background p-1",
        className,
      )}
      {...props}
    />
  );
}

export function MenubarTrigger({
  className,
  ...props
}: UIProps<typeof BaseMenu.Trigger>) {
  return (
    <BaseMenu.Trigger
      className={cn(
        "rounded-md px-3 py-1 text-sm font-medium outline-none hover:bg-accent focus-visible:bg-accent data-popup-open:bg-accent",
        className,
      )}
      {...props}
    />
  );
}

/* --------------------------- Context menu --------------------------- */

export const ContextMenu = BaseContextMenu.Root;
export const ContextMenuTrigger = BaseContextMenu.Trigger;

export function ContextMenuContent({
  className,
  ...props
}: UIProps<typeof BaseContextMenu.Popup>) {
  return (
    <BaseContextMenu.Portal>
      <BaseContextMenu.Positioner className={positionerBase}>
        <BaseContextMenu.Popup className={cn(popup, className)} {...props} />
      </BaseContextMenu.Positioner>
    </BaseContextMenu.Portal>
  );
}

export function ContextMenuItem({
  className,
  ...props
}: UIProps<typeof BaseContextMenu.Item>) {
  return <BaseContextMenu.Item className={cn(itemBase, className)} {...props} />;
}

export function ContextMenuSeparator({
  className,
  ...props
}: UIProps<typeof BaseContextMenu.Separator>) {
  return (
    <BaseContextMenu.Separator className={cn(separator, className)} {...props} />
  );
}
