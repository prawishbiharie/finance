"use client";

import { ChevronsUpDown, LogOut, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { NewWorkspaceForm } from "@/components/settings/new-workspace-form";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { goToWorkspace } from "@/components/workspace";
import { WorkspaceMark } from "@/components/workspace-mark";
import { authRoutes } from "@/config/routes";
import { authClient } from "@/lib/auth-client";
import { cn, initials } from "@/lib/utils";
import { roles, type WorkspaceLink } from "@/lib/workspaces";
import { switchWorkspace } from "@/server/workspace-actions";

/** Where the menu sits; picks the trigger's look and where the menu opens. */
export type WorkspaceSwitcherVariant = "sidebar" | "rail" | "compact";

const placement = {
  sidebar: { side: "top", align: "start" },
  rail: { side: "right", align: "end" },
  compact: { side: "bottom", align: "end" },
} as const;

/**
 * The open workspace, with a menu to switch, add one or sign out; settings and theme have their own
 * place in the app. "sidebar": a full-width row at the bottom of the sidebar; "rail": just the mark, for the folded sidebar;
 * "compact": just the mark, in the mobile top bar.
 */
export function WorkspaceSwitcher({
  workspaces,
  open,
  waiting,
  waitingDot,
  person,
  variant = "sidebar",
}: {
  workspaces: WorkspaceLink[];
  open: WorkspaceLink;
  /** How much there is to act on in each of the others, by its id. */
  waiting: Record<string, React.ReactNode>;
  /** On the mark, when there is anything in one of them. */
  waitingDot: React.ReactNode;
  /** Who is signed in, shown beside the sign-out button. */
  person: { name: string; email: string; image?: string | null };
  variant?: WorkspaceSwitcherVariant;
}) {
  const router = useRouter();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const row = variant === "sidebar";

  async function change(id: string) {
    if (id === open.id) return;
    const result = await switchWorkspace(id);
    if (!result.ok) return void toast.error(result.error);
    goToWorkspace(id);
  }

  async function signOut() {
    await authClient.signOut({
      fetchOptions: {
        onSuccess: () => {
          router.push(authRoutes.afterSignOut);
          router.refresh();
        },
      },
    });
  }

  return (
    <>
      <Menu>
        <MenuTrigger
          aria-label={`Workspace: ${open.name}. Switch or sign out`}
          className={cn(
            "outline-none focus-visible:ring-2 focus-visible:ring-ring",
            row
              ? "flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-nav-hover data-popup-open:bg-nav-active"
              : "flex size-9 shrink-0 items-center justify-center rounded-lg",
          )}
        >
          <span className="relative">
            <WorkspaceMark workspace={open} />
            {waitingDot}
          </span>
          {row && (
            <>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{open.name}</span>
                {open.role !== "owner" && <span className="truncate text-xs text-muted-foreground">{roles[open.role].label}</span>}
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </>
          )}
        </MenuTrigger>
        {/* As wide as the sidebar's items; beside a mark it has its own width. */}
        <MenuContent side={placement[variant].side} align={placement[variant].align} className={cn("max-h-(--available-height) overflow-y-auto", row ? "w-(--anchor-width)" : "w-64")}>
          <MenuRadioGroup aria-label="Workspaces" value={open.id} onValueChange={change}>
            {workspaces.map((workspace) => (
              <MenuRadioItem key={workspace.id} value={workspace.id} closeOnClick>
                <WorkspaceMark workspace={workspace} className="size-6 rounded-md text-[10px]" />
                <span className="truncate" title={workspace.name}>
                  {workspace.name}
                </span>
                {workspace.id !== open.id && waiting[workspace.id]}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
          <MenuItem onClick={() => setAdding(true)}>
            {/* As wide as a workspace's mark, so all names line up. */}
            <span className="flex size-6 shrink-0 items-center justify-center text-muted-foreground">
              <Plus className="size-4" aria-hidden="true" />
            </span>
            Add workspace
          </MenuItem>
          <MenuSeparator />
          {/* Only the icon signs out, so a click on the name does nothing by accident. */}
          <div className="flex items-center pl-2">
            <Avatar className="mr-2 size-6 bg-muted text-[10px] text-muted-foreground">
              {person.image && <AvatarImage src={person.image} alt="" />}
              <AvatarFallback>{initials(person.name)}</AvatarFallback>
            </Avatar>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm">{person.name}</span>
              <span className="truncate text-xs text-muted-foreground" title={person.email}>
                {person.email}
              </span>
            </span>
            <MenuItem onClick={signOut} aria-label="Sign out" title="Sign out" className="size-8 shrink-0 justify-center p-0 text-muted-foreground">
              <LogOut className="size-4" aria-hidden="true" />
            </MenuItem>
          </div>
        </MenuContent>
      </Menu>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-w-md">
          <DialogTitle>Add workspace</DialogTitle>
          <DialogDescription>Books of their own, apart from the others: for a business, a club or someone you help.</DialogDescription>
          <div className="mt-4">
            <NewWorkspaceForm name="" baseCurrency={open.baseCurrency} workspaces={workspaces} open={open.id} onCancel={() => setAdding(false)} />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
