import { cn } from "@/lib/utils";

/** One bar split into shares of a whole. Decorative: the rows beside it name and count each part. */
export function StackedBar({ parts }: { parts: { key: string; percent: number; className: string }[] }) {
  const shown = parts.filter((part) => part.percent > 0);
  if (shown.length === 0) return null;
  return (
    <span className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
      {shown.map((part) => (
        <span key={part.key} className={cn("h-full min-w-1 basis-0", part.className)} style={{ flexGrow: part.percent }} />
      ))}
    </span>
  );
}
