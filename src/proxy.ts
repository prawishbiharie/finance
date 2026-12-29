import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

import { authRoutes } from "@/config/routes";

/**
 * Optimistic redirect for signed-out visitors: only checks that a session cookie exists.
 * Pages still verify the session (`requireSession()`), since a cookie can be stale or forged.
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const url = new URL(authRoutes.signIn, request.url);
    url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Must be a static literal. Every signed-in page is listed here ("/" redirects to /dashboard).
  matcher: [
    "/dashboard/:path*",
    "/notifications/:path*",
    "/accounts/:path*",
    "/transactions/:path*",
    "/cash-flow/:path*",
    "/reports/:path*",
    "/budget/:path*",
    "/upcoming/:path*",
    "/recurring/:path*",
    "/goals/:path*",
    "/audit-log/:path*",
    "/exchange-rates/:path*",
    "/settings/:path*",
    "/categories/:path*",
    "/payees/:path*",
    "/tags/:path*",
    "/rules/:path*",
    "/setup",
    "/workspaces",
    "/invite/:path*",
  ],
};
