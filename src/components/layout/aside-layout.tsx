import { cn } from "@/lib/utils";

/**
 * The page's content with a summary panel beside it on wide screens, kept in view while the page
 * scrolls. Narrower, the panel comes first (`asideFirst`) or last.
 */
export function AsideLayout({
  aside,
  label,
  asideFirst = true,
  children,
}: {
  aside: React.ReactNode;
  /** Names the panel for screen readers ("Summary"). */
  label: string;
  asideFirst?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
      <aside aria-label={label} className={cn("flex flex-col gap-6 xl:sticky xl:top-24 xl:order-none", asideFirst && "order-first")}>
        {aside}
      </aside>
    </div>
  );
}
