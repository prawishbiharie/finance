import { cn } from "@/lib/utils";

/** About how wide a figure is in its own font size, for `Fit`: digits, narrow marks, then letters. */
export function widthOf(text: string) {
  const marks = text.match(/[\s.,'’]/g)?.length ?? 0;
  const digits = text.match(/\d/g)?.length ?? 0;
  const ems = marks * 0.3 + digits * 0.65 + (text.length - marks - digits) * 0.7;
  return { "--ems": ems.toFixed(2) } as React.CSSProperties;
}

/**
 * Keeps a figure whole. One too wide for its place would run under what is beside it and read as
 * another amount, so its text gets smaller, then wraps. Takes a string or a `Money`. It needs a
 * width of its own: it can't stand in a box that takes its size from what is in it.
 */
export function Fit({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("fit-figure block min-w-0", className)}>
      {typeof children === "string" ? <span style={widthOf(children)}>{children}</span> : children}
    </span>
  );
}
