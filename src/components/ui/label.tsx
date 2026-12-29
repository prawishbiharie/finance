import { cn } from "@/lib/utils";

/** Standalone label. Inside a Field, prefer `FieldLabel`. */
export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      className={cn("text-sm leading-none font-medium select-none", className)}
      {...props}
    />
  );
}
