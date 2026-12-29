"use client";

import { ChevronDown, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { appGroups, settingsLink, type NavItem } from "@/config/nav";
import { isActivePath } from "@/config/routes";
import { cn } from "@/lib/utils";
import { SearchButton } from "./command-palette";
import { HeaderButtons } from "./header-buttons";
import { Logo } from "./logo";
import { useSidebarCollapsed } from "./sidebar-state";

/**
 * App chrome. From `lg` up: a header bar across the full width with the logo and the search,
 * settings and fold buttons on the left (each page lays its title and actions over
 * the rest of it, see `AppPage`), and the sidebar fixed beneath it. Folded, the sidebar is an
 * icon rail and the header keeps its place. Below `lg`: a top bar whose menu button opens the
 * same navigation as a sheet. The workspace menu (full row, rail mark, mobile mark) and the
 * notification count are server-rendered (they read the session) and come in as props.
 */
export function AppSidebar({
  workspace,
  railWorkspace,
  compactWorkspace,
  noticeCount,
  noticeDot,
}: {
  workspace: React.ReactNode;
  railWorkspace: React.ReactNode;
  compactWorkspace: React.ReactNode;
  noticeCount: React.ReactNode;
  noticeDot: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="fixed inset-x-0 top-0 z-30 hidden h-16 bg-canvas lg:flex">
        <div className="flex w-60 shrink-0 items-center justify-between gap-2 pl-5 pr-3">
          <Logo name={false} />
          <HeaderButtons />
        </div>
      </div>
      <aside className="fixed bottom-0 left-0 top-16 z-20 hidden w-60 flex-col overflow-hidden bg-canvas transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex collapsed:w-16">
        <SidebarBody
          pathname={pathname}
          badges={{ "/notifications": noticeCount }}
          footer={
            <div className="p-3">
              <div className="collapsed:hidden">{workspace}</div>
              <div className="hidden justify-center collapsed:flex">{railWorkspace}</div>
            </div>
          }
        />
      </aside>

      <div className="sticky top-0 z-40 flex h-14 items-center gap-1 border-b border-card-border bg-canvas/90 px-2 backdrop-blur lg:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger render={<Button variant="ghost" size="icon" aria-label="Open menu" className="relative" aria-describedby="menu-dot" />}>
            <Menu className="size-5" />
            <span id="menu-dot">{noticeDot}</span>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 gap-0 bg-canvas p-0">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <SheetDescription className="sr-only">App navigation</SheetDescription>
            <SidebarBody pathname={pathname} badges={{ "/notifications": noticeCount }} sheet onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>
        <Logo className="ml-1" />
        <div className="ml-auto flex items-center gap-1">
          <SearchButton compact />
          {compactWorkspace}
        </div>
      </div>
    </>
  );
}

/**
 * The navigation. In the desktop sidebar search and settings sit in the header bar instead; the
 * mobile sheet (`sheet`) has no header bar, so it brings the logo, search and settings along.
 */
function SidebarBody({
  pathname,
  sheet = false,
  footer,
  onNavigate,
  badges,
}: {
  pathname: string;
  /** Shown at the end of the link with that address. */
  badges: Record<string, React.ReactNode>;
  sheet?: boolean;
  footer?: React.ReactNode;
  onNavigate?: () => void;
}) {
  // Folding only applies to the desktop sidebar; there the labels become tooltips.
  const folded = useSidebarCollapsed() && !sheet;

  return (
    <div className="@container flex h-full min-h-0 flex-col">
      {sheet && (
        <>
          <div className="flex h-16 shrink-0 items-center px-5">
            <Logo onClick={onNavigate} />
          </div>
          <div className="px-3 pb-3">
            <SearchButton onOpen={onNavigate} />
          </div>
        </>
      )}
      <nav
        aria-label="Main"
        className={cn("flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pb-2 [scrollbar-color:var(--color-border)_transparent] [scrollbar-width:thin] overflow-x-hidden pl-3", !sheet && "pt-4")}
      >
        {appGroups.map((group, index) => (
          <NavGroup key={group.label ?? index} group={group} pathname={pathname} folded={folded} badges={badges} onNavigate={onNavigate} />
        ))}
      </nav>
      {sheet && (
        <div className="flex flex-col gap-0.5 px-3 py-3">
          <NavLink item={settingsLink} active={isActivePath(pathname, settingsLink.href)} onNavigate={onNavigate} />
        </div>
      )}
      {footer}
    </div>
  );
}

const CLOSED_KEY = "nav-organise-closed";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function readClosed() {
  try {
    return localStorage.getItem(CLOSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeClosed(closed: boolean) {
  try {
    localStorage.setItem(CLOSED_KEY, closed ? "1" : "0");
  } catch {
    // Storage is blocked: the group just doesn't stay closed.
  }
  listeners.forEach((listener) => listener());
}

/** A group of links under its heading. On the folded rail a divider stands in for the heading. */
function NavGroup({
  group: { label, foldable, items },
  pathname,
  folded,
  badges,
  onNavigate,
}: {
  badges: Record<string, React.ReactNode>;
  group: (typeof appGroups)[number];
  pathname: string;
  folded: boolean;
  onNavigate?: () => void;
}) {
  const stored = useSyncExternalStore(subscribe, readClosed, () => false);
  // Never closed on the rail, which has no heading to open it with.
  const closed = Boolean(foldable) && stored && !folded;
  // A closed group still shows where you are.
  const shown = closed ? items.filter((item) => isActivePath(pathname, item.href)) : items;
  const heading = "flex h-8 w-full items-end px-[11px] pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase";

  return (
    // The sidebar's width less its margins: a scrollbar then sits in the margin, and the links stay as wide as the workspace row.
    <div role="group" aria-label={label} className="flex w-[calc(100cqw-1.5rem)] flex-col gap-0.5">
      {label &&
        (folded ? (
          <div className="mx-2 my-1.5 border-t border-card-border" aria-hidden="true" />
        ) : foldable ? (
          <button
            type="button"
            aria-expanded={!closed}
            onClick={() => writeClosed(!closed)}
            className={cn(heading, "justify-between rounded-md outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}
          >
            {label}
            <ChevronDown className={cn("size-3.5 transition-transform", closed && "-rotate-90")} aria-hidden="true" />
          </button>
        ) : (
          <div className={heading} aria-hidden="true">
            {label}
          </div>
        ))}
      {shown.map((item) => (
        <NavLink key={item.href} item={item} active={isActivePath(pathname, item.href)} tooltip={folded} badge={badges[item.href]} onNavigate={onNavigate} />
      ))}
    </div>
  );
}

/**
 * A sidebar link. The icon keeps its place when the sidebar folds (the label is clipped, not
 * removed, so it still names the link); folded, the label shows as a tooltip.
 */
function NavLink({
  item,
  active,
  tooltip = false,
  badge,
  onNavigate,
}: {
  badge?: React.ReactNode;
  item: NavItem;
  active: boolean;
  tooltip?: boolean;
  onNavigate?: () => void;
}) {
  const { href, label, icon: Icon } = item;
  const link = (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-3 overflow-hidden whitespace-nowrap rounded-lg px-[11px] py-2 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-nav-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        active && "bg-nav-active text-foreground hover:bg-nav-active",
      )}
    >
      <Icon className={cn("size-[18px] shrink-0", active && "text-nav-icon-active")} aria-hidden="true" />
      {label}
      {badge}
    </Link>
  );

  return (
    <Tooltip disabled={!tooltip}>
      <TooltipTrigger render={link} />
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
