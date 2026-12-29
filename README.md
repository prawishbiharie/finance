<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.webp">
    <img src="docs/images/banner-light.webp" alt="Finance: personal finance on a real double-entry ledger" width="100%">
  </picture>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-171412?logo=nextdotjs&logoColor=white" alt="Next.js 16">
  <img src="https://img.shields.io/badge/React-19-171412?logo=react&logoColor=61dafb" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-5-171412?logo=typescript&logoColor=4f9ae8" alt="TypeScript 5">
  <img src="https://img.shields.io/badge/PostgreSQL-17-171412?logo=postgresql&logoColor=7fb0dc" alt="PostgreSQL 17">
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-171412?logo=tailwindcss&logoColor=38bdf8" alt="Tailwind CSS 4">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-171412" alt="License: AGPL-3.0"></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#going-live">Going live</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#use-of-ai">Use of AI</a> ·
  <a href="#documentation">Documentation</a>
</p>

Finance is a web app you host yourself for your accounts, bills, budgets and goals, in any mix of currencies. You fill in simple forms ("I paid 42 for groceries from my bank account"); underneath, every transaction is a balanced double-entry record, and the database refuses one that doesn't add up.

It doesn't connect to your bank: you add transactions yourself or import a file from your bank. Your books stay in your own database and file storage.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.webp">
  <img src="docs/images/dashboard-light.webp" alt="The dashboard, with what is safe to spend, a cash forecast, what needs attention and what is coming up" width="100%">
</picture>

## Features

**Money**

- **Accounts** for bank, cash, savings, investments, credit cards, prepaid cards and loans, with net worth over time.
- **Transactions** with split categories, refunds, tags, and receipts you can preview.
- **Bills, invoices and recurring payments**, paid in full or in parts, with what is overdue and what is next.
- **Several currencies**, with daily exchange rates or your own.

**Planning and insight**

- **Dashboard** of widgets you drag, resize, add and remove, including a cash forecast and what is safe to spend.
- **Budgets** per category and month, and **savings goals** that can follow an account's balance.
- **Cash flow and reports** by category or payee, for any period.
- **Notifications** for what is due, over budget or about to go below zero.

**Control over your data**

- **Import** bank files (CSV, OFX, QFX, QIF) with a preview and duplicate warnings, and **rules** that categorise them.
- **Export** to CSV, Excel, JSON or QIF, and full backups you can restore.
- **Audit log** of every change, with the values before and after, and a way to restore what was deleted.
- **Workspaces** that keep books apart, such as home and a business, each with members who can edit or only view.
- **Two-factor sign-in** and passkeys.

It works on phones too, can be installed as an app, and has a light and a dark theme.

## Screenshots

<table>
  <tr>
    <td width="50%">
      <p align="center"><b>Accounts</b> and net worth</p>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/accounts-dark.webp">
        <img src="docs/images/accounts-light.webp" alt="Accounts page with net worth over time and accounts by group">
      </picture>
    </td>
    <td width="50%">
      <p align="center"><b>Transactions</b> by day</p>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/transactions-dark.webp">
        <img src="docs/images/transactions-light.webp" alt="Transactions page, grouped by day, with categories and tags">
      </picture>
    </td>
  </tr>
  <tr>
    <td>
      <p align="center"><b>Cash flow</b> per month</p>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/cash-flow-dark.webp">
        <img src="docs/images/cash-flow-light.webp" alt="Cash flow page with income against expenses per month">
      </picture>
    </td>
    <td>
      <p align="center"><b>Reports</b> by category</p>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/reports-dark.webp">
        <img src="docs/images/reports-light.webp" alt="Reports page with spending by category and per month">
      </picture>
    </td>
  </tr>
  <tr>
    <td>
      <p align="center"><b>Recurring</b> payments and income</p>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/recurring-dark.webp">
        <img src="docs/images/recurring-light.webp" alt="Recurring page with bills, subscriptions and income that repeat">
      </picture>
    </td>
    <td>
      <p align="center"><b>Goals</b> and their progress</p>
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/goals-dark.webp">
        <img src="docs/images/goals-light.webp" alt="Goals page with progress per goal">
      </picture>
    </td>
  </tr>
</table>

<sub>The person, companies and amounts in these screenshots are made up.</sub>

## Quick start

You need [Node.js](https://nodejs.org) 22.13 or newer and [Docker](https://www.docker.com), which runs the database and the file storage.

```bash
cp .env.example .env.local     # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
npm install
npm run services:up            # Postgres and file storage, in Docker
npm run db:migrate             # create the tables
npm run dev
```

Open [localhost:3000](http://localhost:3000) and sign up. The app asks for your currency and time zone, then helps you add your first accounts.

After pulling changes, run `npm install` and `npm run db:migrate` again.

## Configuration

Settings are environment variables. [`.env.example`](.env.example) lists them all, with values that work for local development.

| Variable | Needed | What it is for |
| --- | --- | --- |
| `DATABASE_URL` | Always | The Postgres database |
| `BETTER_AUTH_SECRET` | Always | Signs sessions; at least 32 random characters |
| `NEXT_PUBLIC_APP_URL` | When live | The app's own address; links in emails and passkeys depend on it |
| `S3_…` | Optional | Storage for receipts, on any S3-compatible service. Without it, uploads are off |
| `SMTP_…`, `EMAIL_FROM` | Optional | Email for password resets, verification and invitations. Without it, nothing is sent |
| `REDIS_URL` | Optional | Shares rate limits between servers and queues background jobs |
| `NEXT_PUBLIC_ERROR_TRACKING_DSN` | Optional | Sends errors to GlitchTip, Sentry or a similar service |

## Going live

1. Set the variables above for production, with a new `BETTER_AUTH_SECRET` and your real address.
2. Run `npm ci`, `npm run db:migrate`, `npm run build` and `npm start`, behind HTTPS.
3. Create your own account first. Then close sign-up in **Settings → Sign-up**, so others can only join by invitation.
4. Back up the database and the file storage regularly.

[Running it](docs/operations.md) has the details.

## Privacy

Finance has no analytics, ads or tracking.

- **What it keeps.** Your books and receipts, your name, email address and picture, and the IP address and device of your sign-ins, also in the audit log for failed attempts and password reset requests. All of it is in the database and file storage you run it with.
- **What it sends out.** The server asks [Frankfurter](https://frankfurter.dev) for exchange rates, with only currency codes and dates. When you press **Fetch from website** on a payee, it asks that website for its icon. Emails and error reports go to the services you set up, and nowhere if you don't.
- **Who can see it.** The people you invite to a workspace, and whoever runs the server: the app does not encrypt the books in the database.
- **Cookies.** Only for signing in, and to remember which workspace is open and that you hid the getting started list.
- **Leaving.** Download everything in **Settings → Data**. Deleting your account in **Settings → Security** also deletes the workspaces you own, with their files, unless you make someone else the owner first.

Next.js, which the app is built with, normally collects anonymous usage statistics while you develop and build. That is turned off in `next.config.ts`.

If you host Finance for other people, you are responsible for their data and may need a privacy policy of your own.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` / `npm start` | Build for production / run that build |
| `npm test` | Run the tests |
| `npm run lint` / `npm run typecheck` | Check the code / the types |
| `npm run db:generate` | Create a migration from the schema (`src/db/schema/index.ts`) |
| `npm run db:migrate` | Apply migrations |
| `npm run db:push` | Push the schema without a migration (development only) |
| `npm run db:studio` | Browse the database |
| `npm run services:up` / `services:down` | Start / stop Postgres and file storage |
| `npm run db:up` / `db:down` | Start / stop Postgres only |
| `npm run redis:up` / `redis:down` | Start / stop the optional Redis |

**Component kit.** `components/ui/` and `components/form/` are the full component set. Keep every component there, even when no page uses it yet; cleanups only remove app-specific components.

The other conventions are in [Development](docs/development.md).

Built with [Next.js](https://nextjs.org), [Drizzle ORM](https://orm.drizzle.team), [Better Auth](https://www.better-auth.com), [Base UI](https://base-ui.com) and [Tailwind CSS](https://tailwindcss.com). Exchange rates come from [Frankfurter](https://frankfurter.dev).

## Use of AI

Finance is developed with the help of AI, and will continue to be. AI never has the final say: every step is, at the very least, reviewed and approved by a person.

This can make development slower. For an app that keeps track of your money, that is a trade worth making: a wrong figure costs far more than a late feature.

## Documentation

| Document | What is in it |
| --- | --- |
| [How it works](docs/how-it-works.md) | The ledger, every page, the audit log, import and export |
| [Development](docs/development.md) | Project structure, conventions, tests and database changes |
| [Running it](docs/operations.md) | Deploying, sign-in, email, file storage, Redis and monitoring |
| [Error tracking](docs/error-tracking.md) | Setting up GlitchTip or another service |

## License

Finance is free software under the [GNU Affero General Public License, version 3](LICENSE). You may use, change and share it. If you distribute a changed version, or let others use one over a network, you have to offer them its source code under the same license.

It comes without any warranty.
