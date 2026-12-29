import "server-only";

import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware, getIP, isAPIError } from "better-auth/api";
import { and, count, eq, gt } from "drizzle-orm";

import { db } from "@/db";
import { financeAuditEvent } from "@/db/schema";
import type { AuditAction, AuditDetail } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { describeAgent } from "@/lib/user-agent";
import { logEvent } from "@/server/audit";
import { workspacesOf } from "@/server/workspaces";

/** What each of Better Auth's own requests is called in the audit log, once it succeeded. */
const requests: Record<string, AuditAction> = {
  "/sign-in/email": "access.signin",
  "/sign-up/email": "access.signin",
  "/verify-email": "access.signin",
  "/passkey/verify-authentication": "access.signin",
  // Signing in with a code; with someone already signed in, it is the last step of turning it on.
  "/two-factor/verify-totp": "access.signin",
  "/two-factor/verify-backup-code": "access.signin",
  "/two-factor/disable": "access.twofactor-off",
  "/passkey/verify-registration": "access.passkey-add",
  "/passkey/delete-passkey": "access.passkey-delete",
  "/change-password": "access.password",
  "/revoke-session": "access.signout-device",
  "/revoke-sessions": "access.signout-others",
  "/revoke-other-sessions": "access.signout-others",
};

/** Wrong password or code. Judged by the answer: these are only logged when refused this way. */
const signIns = ["/sign-in/email", "/two-factor/verify-totp", "/two-factor/verify-backup-code"];
const RESET = "/request-password-reset";

/** Anyone can cause these without signing in, so only so many an hour are listed per person. */
export const HOURLY_LIMIT = 5;

/** Logs it in every workspace the person can open, with the device they used. */
export async function logAccess(person: { id: string; name: string }, action: AuditAction, headers?: Headers | null, detail?: AuditDetail) {
  // As Better Auth reads it: from x-forwarded-for, which a proxy in front of the app has to set.
  const ip = headers ? getIP(headers, {}) : null;
  const said = { device: describeAgent(headers?.get("user-agent")), ...(ip && { ip }), ...detail };
  for (const { id } of await workspacesOf(person.id)) await logEvent(id, person, action, said);
}

/** A failed sign-in or reset request: listed until there are too many to say anything new. */
async function logAttempt(person: { id: string; name: string }, action: AuditAction, headers?: Headers | null) {
  // The same lines are in each of their workspaces, so one of them says how many there are.
  const [workspace] = await workspacesOf(person.id);
  if (!workspace) return;
  const [{ listed }] = await db
    .select({ listed: count() })
    .from(financeAuditEvent)
    .where(
      and(
        eq(financeAuditEvent.workspaceId, workspace.id),
        eq(financeAuditEvent.actorId, person.id),
        eq(financeAuditEvent.action, action),
        gt(financeAuditEvent.at, new Date(Date.now() - 60 * 60 * 1000)),
      ),
    );
  if (listed >= HOURLY_LIMIT) return;
  await logAccess(person, action, headers, listed === HOURLY_LIMIT - 1 ? { more: true } : undefined);
}

/** Better Auth plugin that puts sign-ins and changes to them in the audit log. */
export const accessLog = () =>
  ({
    id: "access-log",
    hooks: {
      after: [
        {
          matcher: (ctx) => (ctx.path ?? "") in requests,
          handler: createAuthMiddleware(async (ctx) => {
            if (isAPIError(ctx.context.returned)) return;
            const { newSession, session } = ctx.context;
            let action = requests[ctx.path];
            if (action === "access.signin") {
              // No new session: a code or a confirmed address is still needed.
              if (!newSession) return;
              if (session && ctx.path.startsWith("/two-factor/")) {
                if (session.user.twoFactorEnabled) return;
                action = "access.twofactor-on";
              }
            }
            const person = newSession?.user ?? session?.user;
            if (person) await logAccess(person, action, ctx.headers);
          }),
        },
        {
          matcher: (ctx) => signIns.includes(ctx.path ?? "") || ctx.path === RESET,
          handler: createAuthMiddleware(async (ctx) => {
            const failed = ctx.path !== RESET;
            const { returned, session } = ctx.context;
            // Signed in already, a wrong code belongs to turning two-factor on, not to signing in.
            if (failed ? !isAPIError(returned) || returned.status !== "UNAUTHORIZED" || session : isAPIError(returned)) return;
            let person;
            if (ctx.path.startsWith("/two-factor/")) {
              // Who is signing in is kept behind the cookie the password step set.
              const cookie = await ctx.getSignedCookie(ctx.context.createAuthCookie("two_factor").name, ctx.context.secret);
              const pending = cookie ? await ctx.context.internalAdapter.findVerificationValue(cookie) : null;
              person = pending ? await ctx.context.internalAdapter.findUserById(pending.value) : null;
            } else {
              const email = (ctx.body as { email?: unknown } | undefined)?.email;
              person = typeof email === "string" ? (await ctx.context.internalAdapter.findUserByEmail(email.toLowerCase()))?.user : null;
            }
            if (!person) return;
            // Not awaited: an answer that takes longer for a known address would give it away.
            void logAttempt(person, failed ? "access.signin-failed" : "access.password-reset", ctx.headers).catch((error) =>
              logger.error({ err: error }, "could not log a sign-in attempt"),
            );
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
