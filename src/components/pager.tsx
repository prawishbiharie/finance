"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";

/**
 * Page-level pager for `?page=` lists, keeping the other search params. A client component: a
 * `<Link>` built in a server component reached the kit Button still unresolved on a full page
 * load, so it was rendered as a button (`type="button"` on the link).
 */
export function Pager({
  page,
  pages,
  params,
  basePath,
}: {
  page: number;
  pages: number;
  params: Record<string, string | undefined>;
  basePath: string;
}) {
  if (pages <= 1) return null;
  const href = (target: number) => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value && key !== "page") search.set(key, value);
    if (target > 1) search.set("page", String(target));
    const query = search.toString();
    return query ? `${basePath}?${query}` : basePath;
  };
  return (
    <nav aria-label="Pages" className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      <span>
        {page > 1 && (
          <Button variant="outline" size="sm" render={<Link href={href(page - 1)} />}>
            Previous
          </Button>
        )}
      </span>
      <span className="text-sm text-muted-foreground">
        Page {page} of {pages}
      </span>
      <span className="justify-self-end">
        {page < pages && (
          <Button variant="outline" size="sm" render={<Link href={href(page + 1)} />}>
            Next
          </Button>
        )}
      </span>
    </nav>
  );
}
