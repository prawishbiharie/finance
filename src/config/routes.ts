/**
 * Route constants shared by server code, the proxy and client components.
 * Kept free of React/icon imports so the proxy and server modules stay light.
 */

/** Where auth flows send people. */
export const authRoutes = {
  signIn: "/sign-in",
  signUp: "/sign-up",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
  afterSignIn: "/dashboard",
  afterSignOut: "/sign-in",
} as const;

/** Where an invitation link leads, and the token in such a path. */
export const invitePath = (token: string) => `/invite/${token}`;
export function inviteToken(path: unknown) {
  return typeof path === "string" ? /^\/invite\/([\w-]+)$/.exec(path)?.[1] : undefined;
}

/** True when `href` is the current page or one of its children (`/` only matches itself). */
export function isActivePath(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
