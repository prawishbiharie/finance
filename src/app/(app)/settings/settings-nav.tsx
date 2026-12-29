"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { appSettingsGroup, settingsGroups, type NavItem } from "@/config/nav";
import { cn } from "@/lib/utils";

/**
 * Settings sections. From `lg` up a card per group: Account, Workspace and, for whoever runs the
 * app, App; below it one scrollable row of tabs (the headings would only break the row up). The
 * cards stay in view while the section scrolls, unless the window is too low to hold them.
 */
export function SettingsNav({ appOwner = false }: { appOwner?: boolean }) {
  const pathname = usePathname();
  const activeRef = useRef<HTMLAnchorElement>(null);
  // On small screens the menu is a scrolling row: keep the current section in view.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);

  return (
    <nav
      aria-label="Settings"
      className="-mx-4 flex shrink-0 scroll-px-4 gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:w-72 lg:flex-col lg:gap-6 lg:overflow-visible lg:px-0 lg:[@media(min-height:700px)]:sticky lg:[@media(min-height:700px)]:top-24"
    >
      {(appOwner ? [...settingsGroups, appSettingsGroup] : settingsGroups).map((group) => (
        <div
          key={group.label}
          className="contents lg:block lg:rounded-xl lg:border lg:border-card-border lg:bg-background lg:shadow-card"
        >
          <h2 className="hidden border-b border-border px-5 py-4 font-semibold lg:block">{group.label}</h2>
          <div className="contents lg:flex lg:flex-col lg:gap-0.5 lg:p-2">
            {group.items.map((item) => (
              <SettingsLink key={item.href} item={item} active={pathname === item.href} linkRef={activeRef} />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

function SettingsLink({
  item: { href, label, icon: Icon },
  active,
  linkRef,
}: {
  item: NavItem;
  active: boolean;
  linkRef: React.RefObject<HTMLAnchorElement | null>;
}) {
  return (
    <Link
      href={href}
      ref={active ? linkRef : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-nav-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        active && "bg-primary/10 text-foreground hover:bg-primary/10",
      )}
    >
      <Icon className={cn("size-4 shrink-0", active && "text-nav-icon-active")} aria-hidden="true" />
      {label}
    </Link>
  );
}
