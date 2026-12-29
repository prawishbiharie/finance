import { loadSdk, monitoringEnabled } from "./monitoring";

/** Next.js `onRouterTransitionStart` hook: lets the browser SDK see route transitions. */
export function onRouterTransitionStart(href: string, navigationType: string) {
  if (!monitoringEnabled) return;
  void loadSdk().then((Sentry) => Sentry.captureRouterTransitionStart(href, navigationType));
}
