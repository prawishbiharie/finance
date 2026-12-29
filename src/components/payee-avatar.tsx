"use client";

import { usePayeePicture } from "@/components/payee-pictures";
import { cn } from "@/lib/utils";

/** A payee's picture, or else its first letter in a grey circle. */
export function PayeeAvatar({ name, className }: { name: string; className?: string }) {
  const picture = usePayeePicture(name);
  // The first letter or digit, so "'t Vat" reads T and not an apostrophe.
  const letter = (/[\p{L}\p{N}]/u.exec(name)?.[0] ?? name.trim().charAt(0)).toUpperCase() || "?";
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-sm font-semibold text-muted-foreground",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a small private picture, already sized */}
      {picture ? <img src={picture} alt="" className="size-full object-cover" /> : letter}
    </span>
  );
}
