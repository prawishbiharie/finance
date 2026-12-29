"use client";

import { NavigationMenu as BaseNavigationMenu } from "@base-ui/react/navigation-menu";

import { cn, type UIProps } from "@/lib/utils";
import { ChevronDownIcon } from "./icons";
import { focusRing, popupBase, positionerBase } from "./styles";

export function NavigationMenu({
  className,
  children,
  ...props
}: UIProps<typeof BaseNavigationMenu.Root>) {
  return (
    <BaseNavigationMenu.Root className={cn("relative", className)} {...props}>
      {children}
      <BaseNavigationMenu.Portal>
        <BaseNavigationMenu.Positioner
          sideOffset={8}
          className={cn(
            positionerBase,
            "h-(--positioner-height) w-(--positioner-width) transition-[top,left,right,bottom] duration-200",
          )}
        >
          <BaseNavigationMenu.Popup
            className={cn(
              popupBase,
              "h-(--popup-height) w-(--popup-width) overflow-hidden transition-[width,height,opacity,scale] duration-200",
            )}
          >
            <BaseNavigationMenu.Viewport className="relative size-full overflow-hidden" />
          </BaseNavigationMenu.Popup>
        </BaseNavigationMenu.Positioner>
      </BaseNavigationMenu.Portal>
    </BaseNavigationMenu.Root>
  );
}

export function NavigationMenuList({
  className,
  ...props
}: UIProps<typeof BaseNavigationMenu.List>) {
  return (
    <BaseNavigationMenu.List
      className={cn("flex items-center gap-1", className)}
      {...props}
    />
  );
}

export const NavigationMenuItem = BaseNavigationMenu.Item;

const triggerClass =
  "inline-flex h-9 items-center gap-1 rounded-md px-3 text-sm font-medium transition-colors hover:bg-accent data-popup-open:bg-accent";

export function NavigationMenuTrigger({
  className,
  children,
  ...props
}: UIProps<typeof BaseNavigationMenu.Trigger>) {
  return (
    <BaseNavigationMenu.Trigger
      className={cn(triggerClass, focusRing, className)}
      {...props}
    >
      {children}
      <BaseNavigationMenu.Icon className="transition-transform data-popup-open:rotate-180">
        <ChevronDownIcon />
      </BaseNavigationMenu.Icon>
    </BaseNavigationMenu.Trigger>
  );
}

export function NavigationMenuContent({
  className,
  ...props
}: UIProps<typeof BaseNavigationMenu.Content>) {
  return (
    <BaseNavigationMenu.Content
      className={cn(
        "w-96 max-w-[calc(100vw-2rem)] p-2 transition-[opacity,translate] duration-200 data-starting-style:opacity-0 data-ending-style:opacity-0",
        className,
      )}
      {...props}
    />
  );
}

export function NavigationMenuLink({
  className,
  ...props
}: UIProps<typeof BaseNavigationMenu.Link>) {
  return (
    <BaseNavigationMenu.Link
      className={cn(
        "block rounded-md px-3 py-2 text-sm outline-none hover:bg-accent focus-visible:bg-accent",
        className,
      )}
      {...props}
    />
  );
}

/** A top-level link styled like a trigger. */
export function NavigationMenuTopLink({
  className,
  ...props
}: UIProps<typeof BaseNavigationMenu.Link>) {
  return (
    <BaseNavigationMenu.Link
      className={cn(triggerClass, focusRing, className)}
      {...props}
    />
  );
}
