import { Target } from "lucide-react";

import { cn } from "@/lib/utils";

/** The mark of a goal, the same in every place goals are listed. */
export function GoalIcon({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground", className)}
    >
      <Target className="size-4" />
    </span>
  );
}
