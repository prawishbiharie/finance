"use client";

import { PanelLeftClose, PanelLeftOpen, Search, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/popover";
import { isActivePath } from "@/config/routes";
import { cn } from "@/lib/utils";
import { openCommandPalette, useShortcutLabel } from "./command-palette";
import { setSidebarCollapsed, useSidebarCollapsed } from "./sidebar-state";

/**
 * Look of the small icon buttons in the header bar. Below `lg` (in the mobile bar) they
 * match the bar's 36px touch targets.
 */
export const headerIconButton =
  "size-9 rounded-md text-muted-foreground hover:bg-nav-hover hover:text-foreground data-popup-open:bg-nav-active data-popup-open:text-foreground lg:size-8";

/** A labelled icon button in the header bar: the label shows as a tooltip. */
function HeaderTip({ label, children }: { label: string; children: React.ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The buttons next to the logo: search, settings and folding the sidebar.
 */
export function HeaderButtons() {
  const pathname = usePathname();
  const collapsed = useSidebarCollapsed();
  const shortcut = useShortcutLabel();
  const inSettings = isActivePath(pathname, "/settings");
  const foldLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";

  return (
    <div className="flex items-center gap-0.5">
      <HeaderTip label={`Search (${shortcut})`}>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Search and commands"
          aria-keyshortcuts="Control+K Meta+K"
          onClick={openCommandPalette}
          className={headerIconButton}
        >
          <Search className="size-[18px]" />
        </Button>
      </HeaderTip>
      <HeaderTip label="Settings">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Settings"
          aria-current={inSettings ? "page" : undefined}
          render={<Link href="/settings" />}
          className={cn(headerIconButton, inSettings && "bg-nav-active text-foreground")}
        >
          <Settings className="size-[18px]" />
        </Button>
      </HeaderTip>
      <HeaderTip label={foldLabel}>
        <Button variant="ghost" size="icon" aria-label={foldLabel} onClick={() => setSidebarCollapsed(!collapsed)} className={headerIconButton}>
          {/* CSS picks the icon, so a page that loads folded shows the right one before hydration. */}
          <PanelLeftClose className="size-[18px] collapsed:hidden" />
          <PanelLeftOpen className="hidden size-[18px] collapsed:block" />
        </Button>
      </HeaderTip>
    </div>
  );
}
