import Link from "next/link";

import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

/**
 * The app mark: a rising line on an orange tile (`app/icon.svg` is the favicon version).
 * Plain fills, no gradient ids: the mark renders twice (sidebar and mobile bar) and an id
 * inside a hidden copy would blank the other one.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-7 shrink-0", className)}>
      <rect width="32" height="32" rx="9" className="fill-brand" />
      <path d="M0 9a9 9 0 0 1 9-9h14a9 9 0 0 1 9 9v3C22 9 10 9 0 17Z" fill="#fff" fillOpacity="0.12" />
      <path
        d="M8.5 20.5 13 16l3.5 3 7-7.5M18.5 11.5h5v5"
        fill="none"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The mark and the app name, linking home. `name={false}` keeps just the mark (the header bar). */
export function Logo({ className, onClick, name = true }: { className?: string; onClick?: () => void; name?: boolean }) {
  return (
    <Link
      href="/dashboard"
      onClick={onClick}
      aria-label={name ? undefined : siteConfig.name}
      className={cn(
        "flex items-center gap-2.5 rounded-md text-[15px] font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
    >
      <LogoMark /> {name && siteConfig.name}
    </Link>
  );
}
