import { loadSdk, monitoringEnabled } from "./monitoring";

type RequestErrorArgs = Parameters<
  typeof import("@sentry/nextjs").captureRequestError
>;

/** Next.js `onRequestError` hook: reports errors thrown while rendering on the server/edge. */
export async function onRequestError(...args: RequestErrorArgs) {
  if (!monitoringEnabled) return;
  const Sentry = await loadSdk();
  Sentry.captureRequestError(...args);
}
