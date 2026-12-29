import { APIError } from "better-auth/api";
import { io } from "next/cache";
import { headers } from "next/headers";

import { PasskeysCard, TwoFactorCard } from "@/components/settings/sign-in-methods";
import { ChangePasswordCard, DeleteAccountCard, SessionsCard } from "@/components/settings/security";
import { auth } from "@/lib/auth";
import { requireSession } from "@/lib/session";
import { getSettings } from "@/server/service";
import { openWorkspace, sharedOf, workspacesOf } from "@/server/workspaces";

export const metadata = { title: "Security" };

export default async function SecurityPage() {
  const session = await requireSession();
  // Listing sessions compares their expiry with the clock: request time only, never prerendered.
  await io();
  const requestHeaders = await headers();
  const workspace = await openWorkspace(session.user.id);
  const [sessions, passkeys, settings, workspaces] = await Promise.all([
    // The list of devices is only given to a recent sign-in (a day); older ones are told why.
    auth.api.listSessions({ headers: requestHeaders }).catch((error: unknown) => {
      if (error instanceof APIError && error.body?.code === "SESSION_NOT_FRESH") return null;
      throw error;
    }),
    auth.api.listPasskeys({ headers: requestHeaders }),
    workspace && getSettings(workspace.id),
    workspacesOf(session.user.id),
  ]);
  const timeZone = settings?.timeZone ?? "UTC";
  const own = workspaces.filter(({ role }) => role === "owner");
  const shared = await sharedOf(own.map(({ id }) => id));

  return (
    <>
      <ChangePasswordCard email={session.user.email} verified={session.user.emailVerified} />
      <TwoFactorCard enabled={Boolean(session.user.twoFactorEnabled)} />
      <PasskeysCard timeZone={timeZone} passkeys={passkeys.map(({ id, name, createdAt }) => ({ id, name: name ?? null, createdAt: createdAt ?? null }))} />
      <SessionsCard
        timeZone={timeZone}
        currentToken={session.session.token}
        sessions={sessions && sessions.map(({ id, token, userAgent, ipAddress, createdAt }) => ({
          id,
          token,
          userAgent,
          ipAddress,
          createdAt,
        }))}
      />
      <DeleteAccountCard workspaces={own.map(({ name }) => name)} shared={own.filter(({ id }) => shared.has(id)).map(({ name }) => name)} />
    </>
  );
}
