"use client";

import { ChevronRight } from "lucide-react";

import { goToWorkspace } from "@/components/workspace";
import { WorkspaceMark } from "@/components/workspace-mark";
import { roles, type WorkspaceLink } from "@/lib/workspaces";

export function WorkspaceChoices({ workspaces }: { workspaces: WorkspaceLink[] }) {
  return (
    <ul className="-mx-2 flex flex-col">
      {workspaces.map((workspace) => (
        <li key={workspace.id}>
          <button
            type="button"
            onClick={() => goToWorkspace(workspace.id)}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <WorkspaceMark workspace={workspace} />
            <span className="flex min-w-0 flex-1 flex-col text-sm">
              <span className="truncate font-medium">{workspace.name}</span>
              <span className="text-muted-foreground">{roles[workspace.role].label}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}
