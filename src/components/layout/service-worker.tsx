"use client";

import { useEffect } from "react";

/** Registers `public/sw.js`. Browsers only allow it over HTTPS or on localhost. */
export function ServiceWorker() {
  useEffect(() => {
    // The app works the same without it, so a refusal (private window, settings) is ignored.
    navigator.serviceWorker?.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  }, []);
  return null;
}
