"use client";

import { Tabs as BaseTabs } from "@base-ui/react/tabs";

import { cn, type UIProps } from "@/lib/utils";
import { focusRing, segmentedItem, segmentedTrack } from "./styles";

export function Tabs({ className, ...props }: UIProps<typeof BaseTabs.Root>) {
  return (
    <BaseTabs.Root className={cn("flex flex-col gap-3", className)} {...props} />
  );
}

export function TabsList({
  className,
  children,
  ...props
}: UIProps<typeof BaseTabs.List>) {
  return (
    <BaseTabs.List
      className={cn(segmentedTrack, className)}
      {...props}
    >
      {children}
      <BaseTabs.Indicator className="absolute top-(--active-tab-top) left-(--active-tab-left) -z-0 h-(--active-tab-height) w-(--active-tab-width) rounded-md bg-background shadow-sm transition-all duration-200" />
    </BaseTabs.List>
  );
}

export function TabsTab({
  className,
  ...props
}: UIProps<typeof BaseTabs.Tab>) {
  return (
    <BaseTabs.Tab
      className={cn(segmentedItem, "data-active:text-foreground", focusRing, className)}
      {...props}
    />
  );
}

export function TabsPanel({
  className,
  ...props
}: UIProps<typeof BaseTabs.Panel>) {
  return (
    <BaseTabs.Panel
      className={cn("text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
      {...props}
    />
  );
}
