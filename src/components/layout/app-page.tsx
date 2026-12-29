import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * Keeps the title row right of the header's logo cell (15rem) when the sidebar folds to its 4rem
 * rail: the page moves 11rem left, so the row moves 11rem back. A margin, not padding, so the row
 * never lies over the header buttons (it sits above the header bar and would take their clicks).
 * It eases with the layout's padding, so the title stays put while the content widens.
 */
export const headerInset =
  "lg:transition-[margin] lg:duration-200 lg:ease-out motion-reduce:transition-none lg:collapsed:ml-44";

/**
 * Frame of every signed-in page: its title and main actions, then the content across the full
 * width. From `lg` up the title row sits in the app's header bar, to the right of the logo (it
 * is transparent over the bar, which the layout renders); the description then opens the
 * content. Below `lg` it all stacks at the top of the page. A page inside a section (one
 * transaction, a form) passes `section`: the header then shows the section's name, linking back
 * to it, and the page's own title opens the content. Sections are spaced by the `gap`.
 */
export function AppPage({
  title,
  description,
  actions,
  section,
  ownTitle = false,
  tabs,
  tabsAtEnd = false,
  className,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  section?: { label: string; href: string };
  /** With `section`: the content renders the page's `h1` itself. */
  ownTitle?: boolean;
  /** Views of the page, as links beside its title. */
  tabs?: { href: string; label: string; active: boolean }[];
  /** Puts the tabs on the right, by the actions, instead of beside the title. */
  tabsAtEnd?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const headerTitle = "truncate text-xl font-semibold tracking-tight sm:text-2xl lg:text-xl";

  return (
    <>
      <header className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 px-4 pt-6 sm:px-6 lg:sticky lg:top-0 lg:z-40 lg:h-16 lg:flex-nowrap lg:px-8 lg:pt-0", headerInset)}>
        <div className={cn("flex min-w-0 flex-1 basis-60", tabs ? "items-center gap-6 lg:self-stretch" : "flex-col gap-1")}>
          {section ? (
            <Link
              href={section.href}
              aria-label={`Back to ${section.label}`}
              className={cn(headerTitle, "flex items-center gap-2 self-start underline-offset-4 hover:underline")}
            >
              <ArrowLeft className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              {section.label}
            </Link>
          ) : (
            <h1 className={headerTitle}>{title}</h1>
          )}
          {description && !section && !tabs && <p className="text-sm text-muted-foreground lg:hidden">{description}</p>}
          {tabs && (
            <nav aria-label={`${title} views`} className={cn("flex gap-4 self-stretch", tabsAtEnd && "ml-auto")}>
              {tabs.map((tab) => (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={tab.active ? "page" : undefined}
                  className={cn(
                    "flex items-center border-b-2 border-transparent pt-0.5 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    tab.active && "border-foreground text-foreground",
                  )}
                >
                  {tab.label}
                </Link>
              ))}
            </nav>
          )}
        </div>
        {actions && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">{actions}</div>}
      </header>
      <main className={cn("flex w-full flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8", className)}>
        {section && !ownTitle ? (
          <div className="-mb-2 flex min-w-0 flex-col gap-1">
            <h1 className="text-lg font-semibold tracking-tight break-words">{title}</h1>
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
        ) : (
          !section && description && <p className="-mb-2 hidden text-sm text-muted-foreground lg:block">{description}</p>
        )}
        {children}
      </main>
    </>
  );
}
