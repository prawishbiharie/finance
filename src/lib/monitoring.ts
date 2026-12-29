/**
 * Error tracking facade. Together with `monitoring-server.ts` and `monitoring-client.ts`
 * (Next.js runtime hooks), this is the ONLY code that knows which backend is used.
 *
 * Backends that speak the Sentry protocol (GlitchTip, Bugsink, self-hosted Sentry,
 * sentry.io) need no code changes: point NEXT_PUBLIC_ERROR_TRACKING_DSN at them.
 * For a backend that does not (e.g. OpenTelemetry, PostHog), reimplement the
 * functions below; call sites never import a vendor SDK directly.
 *
 * The SDK is loaded lazily and only when a DSN is set, so it costs nothing
 * (no bundle weight, no dev-mode compile time) while error tracking is off.
 *
 * Safe to import from both server and client code (no secrets, no `@/env`).
 */

// A DSN is a public identifier by design, so one variable serves server and browser.
const dsn = process.env.NEXT_PUBLIC_ERROR_TRACKING_DSN;

export const monitoringEnabled = Boolean(dsn);

let sdk: Promise<typeof import("@sentry/nextjs")> | undefined;
/** Loads the SDK once. Only call when `monitoringEnabled` is true. */
export function loadSdk() {
  return (sdk ??= import("@sentry/nextjs"));
}

type InitOptions = {
  /** 0–1. Leave at 0 for backends without performance tracing (GlitchTip is limited, Bugsink has none). */
  tracesSampleRate?: number;
};

/** Called once per runtime from `instrumentation.ts` / `instrumentation-client.ts`. */
export async function initMonitoring({ tracesSampleRate = 0 }: InitOptions = {}) {
  if (!dsn) return; // Opt-in: nothing is loaded or sent until a DSN is configured.

  const Sentry = await loadSdk();
  Sentry.init({ dsn, environment: process.env.NODE_ENV, tracesSampleRate });
}

export function captureException(error: unknown, context?: Record<string, unknown>) {
  if (!monitoringEnabled) return;
  void loadSdk().then((Sentry) =>
    Sentry.captureException(error, context ? { extra: context } : undefined),
  );
}

export function captureMessage(message: string, context?: Record<string, unknown>) {
  if (!monitoringEnabled) return;
  void loadSdk().then((Sentry) =>
    Sentry.captureMessage(message, context ? { extra: context } : undefined),
  );
}

export function setMonitoringUser(user: { id: string; email?: string } | null) {
  if (!monitoringEnabled) return;
  void loadSdk().then((Sentry) => Sentry.setUser(user));
}
