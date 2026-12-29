# Running it

- [Deploying](#deploying)
- [Accounts and sign-in](#accounts-and-sign-in)
- [File storage](#file-storage)
- [Redis (optional)](#redis-optional)
- [Monitoring and security](#monitoring-and-security)

Every setting is an environment variable, listed with its default in [`.env.example`](../.env.example) and checked in `src/env.ts`: a missing or malformed one stops the build.

## Deploying

The app needs Node.js 22.13 or newer, PostgreSQL and, for receipts, any S3-compatible storage.

```bash
npm ci
npm run db:migrate
npm run build
npm start
```

- Install the development packages too: the build and the migrations use them.
- `NEXT_PUBLIC_*` values are built in, so set them before `npm run build`.
- Use a new `BETTER_AUTH_SECRET`, not the one from development. A live app refuses the example from `.env.example`.
- Serve it over HTTPS, behind a proxy that sets `x-forwarded-for` itself: limits per visitor go by that address.
- Create your own account first. The first account decides whether others can sign up.

## Accounts and sign-in

Email and password with Better Auth: sign-up, sign-in, forgot/reset password and email verification. Settings → Profile holds your name, display name and picture; Settings → Security lets you change your password, turn on two-factor sign-in (authenticator app and backup codes), add passkeys, list your sessions and sign them out, and delete your account (with the workspaces you own and their files; a backup is offered first, and it names the ones others use, so you can hand them over).

**Workspaces.** A workspace is one set of books, with its own name, base currency, time zone, members and audit log. You make your first one after signing up and can add more from the menu at the bottom of the sidebar; someone who was invited can do without one of their own. Nothing is shared between them, and there are no totals across them. The browser remembers which one is open in the `finance-workspace` cookie, and each tab keeps its own. Settings → General renames or deletes one; deleting removes its records, receipts and log for everyone.

- **What a new one starts with.** Personal categories, business categories, or a copy of a workspace you can open: its categories, payees, tags and rules, never its accounts, transactions or budgets. Archived categories are left out, and so are rules that look at an amount when the base currency differs. The parts are the same as those a backup can add (`server/setup-parts.ts`).
- **Telling them apart.** Each has a colour behind its initials, or a picture, set under Settings → General. A new one gets a colour the others don't have.
- **What waits elsewhere.** The menu shows how many things need action in each other workspace, counted like the Notifications page with your own choices, and a dot on the open one's mark says there is something.
- **Links.** An address doesn't say which workspace it belongs to. One to something in another of your workspaces says where it is, with a button to open it there (`findElsewhere` in `server/workspaces.ts`); anything you have no access to is simply not found.

**Members.** Settings → Members invites someone by email with a link that works for 7 days and only for that address. They see that workspace alone, until removed or until they leave. **Make owner** in a member’s ⋯ menu hands the workspace over: they become the owner, you stay as someone who can edit, and only they can give it back. Do that before deleting your account if others should keep it.

| | Can view | Can edit | Owner |
| --- | --- | --- | --- |
| See everything, download it, own dashboard and notifications | Yes | Yes | Yes |
| Add, change, delete, import and restore from the audit log | | Yes | Yes |
| Members, workspace settings, replace from a backup, hand it over, delete it | | | Yes |

What is under Account in Settings is each person's own, in every workspace: their profile, how dates and amounts are written, notifications and security.

**In the code.** `requireFinance()` gives a page the open workspace and the person's role, and `requireRole()` hides a page from lower roles. Server Actions say which role they need in `run()` (`server/actions.ts`), and API routes use `openFor()`. The server checks this every time; `useCanEdit()` and `<EditOnly>` only leave out buttons that would be refused. Anything new that reads or writes the books takes its workspace id from one of these.

**Who can sign up.** Anyone, until the first account made in the app switches it off in Settings → Sign-up ("Anyone can sign up"), a page only that account has: from then on it takes an invitation, used through its link and with the address it was sent to. While sign-up is open, an invitation link still takes that address only, as another account could not use it. So make your own account first on a new installation. It is one setting for the whole app (`app_settings`); `signUpGate` in `server/sign-up.ts` refuses the request itself, and a new way to sign up needs its path there. Without any account left, sign-up is open again.

- Passkeys are tied to the host in `NEXT_PUBLIC_APP_URL`, so set it to the real address in production.
- Emails go out over SMTP: set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `EMAIL_FROM` (see `.env.example`). Without `SMTP_HOST` nothing is sent; in development the message is logged, so links can be copied from the terminal. Screens then don't say that an email is on its way (`emailEnabled` in `lib/mailer.ts`).
- `REQUIRE_EMAIL_VERIFICATION=true` blocks sign-in until the email is verified. Turn it on only once email works.
- Auth endpoints are rate-limited per IP (`src/app/api/auth/[...all]/route.ts`). Counts are kept in memory; with more than one instance, set `REDIS_URL` so they share them.

## File storage

See [Receipts and documents](how-it-works.md#receipts-and-documents) for what is stored and for how long. Set `S3_ENDPOINT`, the keys and `S3_FORCE_PATH_STYLE`; without them the app runs with uploads switched off.

## Redis (optional)

Without `REDIS_URL` nothing needs Redis. To switch it on: `npm run redis:up`, set
`REDIS_URL=redis://localhost:6379` in `.env.local` and restart the app. It then

- counts rate limits (API routes and Better Auth's sign-in limits) for all server instances together, and
- queues emails and the clean-up of deleted files (`src/server/jobs.ts`), retrying failures up to five times.
  The worker runs inside the Next.js server, so there is no second process to start.

If Redis goes down the app carries on as without it: limits are counted per instance and jobs run right away.
On serverless hosting the in-server worker does not suit; run the worker as its own process there.

## Monitoring and security

- `GET /api/health` returns status and a database ping (503 when the database is down).
- Security headers, including a Content-Security-Policy, are set in `next.config.ts`. Inline scripts stay allowed because cached pages can't carry a nonce. A new external script, image or API host has to be added there.
- Error tracking is off until `NEXT_PUBLIC_ERROR_TRACKING_DSN` is set. See [Error tracking](error-tracking.md).
