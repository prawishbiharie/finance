import { cn, initials } from "@/lib/utils";
import { workspaceColors, type WorkspaceLook } from "@/lib/workspaces";

/** A workspace's picture, or its initials on its colour. A square, where people are in a circle. */
export function WorkspaceMark({ workspace: { name, color, picture }, className }: { workspace: WorkspaceLook; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg text-xs font-semibold",
        picture ? "bg-muted" : (workspaceColors[color] ?? workspaceColors.neutral).mark,
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a small private picture, already sized */}
      {picture ? <img src={picture} alt="" className="size-full object-cover" /> : initials(name)}
    </span>
  );
}
