import type { MetadataRoute } from "next";

import { siteConfig } from "@/config/site";

/** What a browser needs to install the app (served at `/manifest.webmanifest`). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: siteConfig.description,
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    // The splash screen behind the icon; matches the dark background.
    background_color: "#141211",
    theme_color: "#141211",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Transactions", url: "/transactions" },
      { name: "Accounts", url: "/accounts" },
    ],
  };
}
