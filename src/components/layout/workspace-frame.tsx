import { cacheLife } from "next/cache";
import { Suspense } from "react";

import { FormatProvider } from "@/components/format";
import { WaitingCount, WaitingDot } from "@/components/notifications/notifications";
import { WorkspaceProvider } from "@/components/workspace";
import { getCurrentSession } from "@/lib/session";
import type { WorkspaceLink } from "@/lib/workspaces";
import { getFormat } from "@/server/format";
import { openWorkspace, workspacesOf } from "@/server/workspaces";
import { WorkspaceSwitcher, type WorkspaceSwitcherVariant } from "./workspace-switcher";

/** The person's workspaces and the open one. A private cache, like the session (see lib/session.ts). */
async function myWorkspaces(): Promise<{ list: WorkspaceLink[]; open?: WorkspaceLink }> {
  "use cache: private";
  cacheLife("minutes");
  const session = await getCurrentSession();
  if (!session) return { list: [] };
  const [list, open] = await Promise.all([workspacesOf(session.user.id), openWorkspace(session.user.id)]);
  return { list, open };
}

/** Tells everything in it which workspace is open, what the person can do there and how they want dates and amounts written. */
export async function WorkspaceFrame({ children }: { children: React.ReactNode }) {
  const [{ open }, { settings }] = await Promise.all([myWorkspaces(), getFormat()]);
  return (
    <FormatProvider settings={settings}>
      <WorkspaceProvider workspace={open}>{children}</WorkspaceProvider>
    </FormatProvider>
  );
}

/** The workspace menu. Reads the session, so render it inside <Suspense>. */
export async function WorkspaceMenu({ variant }: { variant?: WorkspaceSwitcherVariant }) {
  const [session, { list, open }] = await Promise.all([getCurrentSession(), myWorkspaces()]);
  // Pages without a session or an open workspace redirect; this only renders in that brief window.
  if (!session || !open) return null;
  const { name, displayName, email, image } = session.user;
  const others = list.filter(({ id }) => id !== open.id).map(({ id }) => id);
  return (
    <WorkspaceSwitcher
      workspaces={list}
      open={open}
      // Worked out from the other books, so they come in later than the menu.
      waiting={Object.fromEntries(
        others.map((id) => [
          id,
          <Suspense key={id} fallback={null}>
            <WaitingCount workspaceId={id} />
          </Suspense>,
        ]),
      )}
      waitingDot={
        others.length > 0 && (
          <Suspense fallback={null}>
            <WaitingDot workspaceIds={others} />
          </Suspense>
        )
      }
      person={{ name: displayName || name, email, image }}
      variant={variant}
    />
  );
}
