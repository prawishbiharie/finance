"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { SearchBox } from "@/components/search-box";

/**
 * Search box for the page header: searches as you type, the cross clears. `href` gives the page's
 * address for a search; keep it the same function between renders.
 */
export function HeaderSearch({ q: current, label, href }: { q?: string; label: string; href: (q?: string) => string }) {
  const router = useRouter();
  const [query, setQuery] = useState(current ?? "");
  // A new search from elsewhere (a cleared chip, the back button) shows up in the box.
  const [shownFor, setShownFor] = useState(current);
  const [sent, setSent] = useState(current);
  if (current !== shownFor) {
    setShownFor(current);
    // Not when it is this box's own search arriving: more may have been typed since.
    if (current !== sent) setQuery(current ?? "");
  }

  // Waits for a pause in typing. Replaces the URL, so Back doesn't step through every letter.
  useEffect(() => {
    const q = query.trim() || undefined;
    if (q === current) return;
    const timer = setTimeout(() => {
      setSent(q);
      router.replace(href(q));
    }, 300);
    return () => clearTimeout(timer);
  }, [query, current, href, router]);

  return (
    <SearchBox
      value={query}
      label={label}
      onChange={setQuery}
      onClear={() => {
        setQuery("");
        if (current) router.push(href());
      }}
      onSubmit={() => router.push(href(query.trim() || undefined))}
    />
  );
}
