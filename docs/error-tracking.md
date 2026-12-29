# Error tracking

Errors are reported through `src/lib/monitoring.ts` (plus the two small Next.js hook files
`monitoring-server.ts` and `monitoring-client.ts`). Nothing else in the app imports a vendor SDK. Nothing is sent until `NEXT_PUBLIC_ERROR_TRACKING_DSN` is set.

## Default: GlitchTip (self-hosted)

1. Set `GLITCHTIP_SECRET_KEY` to a long random string in `.env`; Docker Compose does not read `.env.local`.
2. `docker compose --profile errors up -d`
3. Open http://localhost:8000, create your account, then an organization and a project.
4. Copy the project's DSN into `NEXT_PUBLIC_ERROR_TRACKING_DSN` in `.env.local` and restart the app.
5. Set `ENABLE_USER_REGISTRATION` to `"false"` in `docker-compose.yml` once your account exists.

Test it by throwing from a server component or calling `captureException(new Error("test"))`.

## Switching providers

| Target | What to change |
| --- | --- |
| Bugsink, self-hosted Sentry, sentry.io | Only the DSN. Nothing in the code changes. |
| A non-Sentry backend (OpenTelemetry, PostHog, …) | Reimplement `initMonitoring`, `captureException`, `captureMessage` and `setMonitoringUser` in `src/lib/monitoring.ts`, and the `onRequestError` / `onRouterTransitionStart` hooks in `monitoring-server.ts` / `monitoring-client.ts`, then swap the dependency. |

For Bugsink or GlitchTip, leave `ERROR_TRACKING_TRACES_SAMPLE_RATE=0`: performance tracing
is limited or unsupported there.

## Source maps

`@sentry/nextjs` is used as a plain SDK, without the Sentry build plugin (`withSentryConfig`),
because that targets Sentry's cloud. Production stack traces are therefore minified
until you upload source maps. GlitchTip accepts uploads through `sentry-cli`; add that step
to CI if you need readable traces.

## Calling it from app code

```ts
import { captureException } from "@/lib/monitoring";

try {
  await doThing();
} catch (error) {
  captureException(error, { userId });
  throw error;
}
```
