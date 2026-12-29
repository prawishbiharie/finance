import "server-only";

import { auth } from "@/lib/auth";
import { allows, type Role } from "@/lib/workspaces";
import { NOT_AVAILABLE, openWorkspace, refusal, workspacesOf } from "@/server/workspaces";

/**
 * The checks of a route handler that works on the books: a session, a workspace that is open, and
 * a role that takes at least `needed`. Gives the answer to send back when one of them fails.
 * `id` is for an address that names the workspace itself, whichever one is open.
 */
export async function openFor(request: Request, needed: Role, signIn: string, id?: string) {
  const refuse = (error: string, status: number) => ({ error: Response.json({ error }, { status }) });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return refuse(signIn, 401);
  const workspace = id === undefined ? await openWorkspace(session.user.id) : (await workspacesOf(session.user.id)).find((one) => one.id === id);
  if (!workspace) return refuse(NOT_AVAILABLE, 403);
  if (!allows(workspace.role, needed)) return refuse(refusal(needed), 403);
  return { workspaceId: workspace.id, person: session.user };
}
