import "server-only";

import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { asc } from "drizzle-orm";

import { inviteToken } from "@/config/routes";
import { db } from "@/db";
import { appSettings, user } from "@/db/schema";
import { logAccess } from "@/server/access-log";
import { openInvite, WorkspaceError } from "@/server/workspaces";

/*
 * Who may create an account. One setting for the whole installation, so it belongs to whoever made
 * the first account, not to the owner of each workspace.
 */

/** Whether this is the oldest account there is. */
export async function isAppOwner(userId: string) {
  const [first] = await db.select({ id: user.id }).from(user).orderBy(asc(user.createdAt), asc(user.id)).limit(1);
  return first?.id === userId;
}

/** Whether anyone may sign up. Without any account it is always open, or nobody could ever get in again. */
export async function signUpOpen() {
  const [[settings], [someone]] = await Promise.all([
    db.select({ open: appSettings.signUpOpen }).from(appSettings),
    db.select({ id: user.id }).from(user).limit(1),
  ]);
  return !someone || (settings?.open ?? true);
}

export async function setSignUpOpen(person: { id: string; name: string }, open: boolean, headers?: Headers) {
  if (!(await isAppOwner(person.id))) throw new WorkspaceError("Only the first account of this app can change this.");
  await db.insert(appSettings).values({ signUpOpen: open }).onConflictDoUpdate({ target: appSettings.id, set: { signUpOpen: open } });
  await logAccess(person, open ? "access.signup-open" : "access.signup-closed", headers);
}

/**
 * Better Auth plugin that refuses a sign-up while it is closed, unless it comes from an invitation:
 * the link it leads on to (`callbackURL`) has to be open and meant for that address. Another
 * address is refused while sign-up is open too: that account could not use the invitation.
 * Email and password is the only way to sign up; a new one needs its path here too.
 */
export const signUpGate = () =>
  ({
    id: "sign-up-gate",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === "/sign-up/email",
          handler: createAuthMiddleware(async (ctx) => {
            const token = inviteToken(ctx.body?.callbackURL);
            const invite = token ? await openInvite(token) : undefined;
            if (invite?.email === String(ctx.body?.email).toLowerCase()) return;
            if (await signUpOpen()) {
              if (!invite) return;
              throw new APIError("FORBIDDEN", { message: "Use the email address your invitation was sent to." });
            }
            throw new APIError("FORBIDDEN", {
              message: "Sign-up is closed. With an invitation, open its link and use the email address it was sent to.",
            });
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
