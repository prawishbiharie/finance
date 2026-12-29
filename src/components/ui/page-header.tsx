import { cn } from "@/lib/utils";
import { Breadcrumbs, type BreadcrumbItem } from "./breadcrumb";

/** Consistent top-of-page block: optional breadcrumbs, title, description and actions. */
export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
  level = 1,
  className,
}: {
  title: string;
  /** 2 inside a section that already has the page's h1 (e.g. a settings section). */
  level?: 1 | 2;
  description?: string;
  actions?: React.ReactNode;
  breadcrumbs?: BreadcrumbItem[];
  className?: string;
}) {
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <header className={cn("flex flex-col gap-3", className)}>
      {breadcrumbs && <Breadcrumbs items={breadcrumbs} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <Heading className={cn("font-semibold tracking-tight", level === 1 ? "text-2xl" : "text-xl")}>{title}</Heading>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
