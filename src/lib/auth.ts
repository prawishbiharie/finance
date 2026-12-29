import "server-only";

import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";

import { db, schema } from "@/db";
import { env } from "@/env";
import { rateLimit } from "@/lib/rate-limit";
import { accessLog, logAccess } from "@/server/access-log";
import { asActor } from "@/server/audit";
import { avatarKey } from "@/server/avatar";
import { enqueue } from "@/server/jobs";
import { redisEnabled } from "@/server/redis";
import { bucket, storageEnabled } from "@/server/s3";
import { signUpGate } from "@/server/sign-up";
import { deleteFilesOf, leaveWorkspace, workspacesOf } from "@/server/workspaces";

/** The workspaces of someone whose account is being deleted: afterwards nothing says which they were. */
const owned = new Map<string, string[]>();

export const auth = betterAuth({
  // Shown in authenticator apps next to the code.
  appName: "Finance",
  baseURL: env.NEXT_PUBLIC_APP_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  // Better Auth counts sign-in attempts itself; with Redis, one count for all servers.
  ...(redisEnabled && {
    rateLimit: {
      customStorage: {
        consume: async (key: string, rule: { window: number; max: number }) => {
          const result = await rateLimit(`better-auth:${key}`, { limit: rule.max, windowMs: rule.window * 1000 });
          return { allowed: result.ok, retryAfter: result.ok ? null : Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000)) };
        },
      },
    },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: env.REQUIRE_EMAIL_VERIFICATION,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      // Not awaited: avoids timing differences that reveal which emails exist.
      void enqueue("email", {
        to: user.email,
        subject: "Reset your password",
        text: `Hi ${user.name},\n\nReset your password: ${url}\n\nIf you did not ask for this, ignore this email.`,
      });
    },
    onPasswordReset: async ({ user }, request) => logAccess(user, "access.password", request?.headers),
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      void enqueue("email", {
        to: user.email,
        subject: "Verify your email",
        text: `Hi ${user.name},\n\nConfirm your email address: ${url}`,
      });
    },
  },
  user: {
    additionalFields: {
      displayName: { type: "string", required: false },
      // Set through `updateFormats`, which checks them.
      dateFormat: { type: "string", required: false, input: false },
      numberFormat: { type: "string", required: false, input: false },
      weekStart: { type: "number", required: false, input: false },
    },
    deleteUser: {
      enabled: true,
      beforeDelete: async (user) => {
        owned.set(user.id, (await workspacesOf(user.id)).filter(({ role }) => role === "owner").map(({ id }) => id));
        // In someone else's workspace their leaving stays in the audit log.
        await asActor(user, () => leaveWorkspace(user.id));
      },
      // Their workspaces go with them; what they had in storage has to be asked for.
      afterDelete: async ({ id }) => {
        const workspaces = owned.get(id) ?? [];
        owned.delete(id);
        if (!storageEnabled) return;
        await enqueue("delete-object", { bucket, key: avatarKey(id) });
        await deleteFilesOf(workspaces);
      },
    },
  },
  // accessLog comes after twoFactor, which holds a sign-in back until the code is given.
  // nextCookies must be last: it lets Server Actions set auth cookies.
  plugins: [twoFactor(), passkey({ rpName: "Finance" }), signUpGate(), accessLog(), nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
