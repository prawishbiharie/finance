import type { NextConfig } from "next";

import "./src/env";

// Next.js sends anonymous usage statistics unless told not to. Set the variable empty to allow it.
process.env.NEXT_TELEMETRY_DISABLED ??= "1";

/** Where error reports go, so the browser may send them there. */
const errorTracking = process.env.NEXT_PUBLIC_ERROR_TRACKING_DSN;

// Cached pages can't carry a per-request nonce, so inline scripts stay allowed. This still stops
// scripts, frames, forms and requests from reaching any other site.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${errorTracking ? ` ${new URL(errorTracking).origin}` : ""}`,
  "object-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000",
  },
];

/** Your own uploaded files may be shown in a frame on the app's own pages: the PDF preview. */
const fileHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy.replace("frame-ancestors 'none'", "frame-ancestors 'self'") },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // AGENTS.md is our own: without these, `next dev` adds its standard text to it.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The dev badge defaults to bottom-left, on top of the sidebar's account and theme buttons.
  devIndicators: { position: "bottom-right" },
  // The app has no public landing page: start on the dashboard (signed-out visitors go to sign-in).
  async redirects() {
    return [{ source: "/", destination: "/dashboard", permanent: false }];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // After the rule above, so these win.
      { source: "/api/files/:id", headers: fileHeaders },
      // Always checked again, so an update to the service worker is picked up.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
