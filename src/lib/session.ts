import "server-only";

import { cacheLife } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { authRoutes } from "@/config/routes";
import { auth } from "@/lib/auth";

/**
 * Data access layer for the session. Two readers:
 *
 * - `getSession()` reads it fresh. Server Actions and Route Handlers use it, since they must
 *   authorize every call on its own.
 * - `getCurrentSession()` is for rendering (pages, layouts, the workspace menu). It is a private
 *   cache: kept per user in the browser, never in a server cache. That lets the signed-in UI
 *   ride along in each route's prefetched App Shell instead of waiting on an uncached database
 *   lookup on every navigation. Signing in or out and profile changes refresh the router, which
 *   drops it.
 *
 * Both read the request, so render their callers inside <Suspense>.
 */

/** Current session, or null, read fresh. Deduplicated per request. */
export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/** Current session, or null, for rendering. */
export async function getCurrentSession() {
  "use cache: private";
  // 5 minutes stale is the minimum for the result to be part of the App Shell.
  cacheLife("minutes");
  return auth.api.getSession({ headers: await headers() });
}

/** Current session for rendering; redirects to sign-in when there is none. */
export async function requireSession() {
  const session = await getCurrentSession();
  if (!session) redirect(authRoutes.signIn);
  return session;
}

/** Sends signed-in users away (for sign-in / sign-up pages). */
export async function redirectIfSignedIn() {
  if (await getCurrentSession()) redirect(authRoutes.afterSignIn);
}
