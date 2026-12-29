# Development

How the code is organised and the conventions it follows. Next.js 16 differs from earlier versions, so check the guides in `node_modules/next/dist/docs/` before relying on what you know.

- [Project structure](#project-structure)
- [Conventions](#conventions)
- [Tests](#tests)
- [Database changes](#database-changes)

## Project structure

```
src/
  app/
    (app)/                Signed-in pages: dashboard, notifications, accounts, transactions, upcoming, recurring,
                          exchange-rates, budget, goals, cash-flow, reports, audit-log, categories, payees, tags, rules, settings
                          (profile, display, notifications, security, general, members, data, sign-up)
    (auth)/               Sign-in, sign-up, password reset
    (onboarding)/         setup (first run: base currency and time zone, then the starter accounts and categories),
                          invite (accepting an invitation) and workspaces (choosing one when the open one is gone)
    api/auth/             Better Auth's own routes, with limits per visitor
    api/files/            Upload (POST /api/files), stream and delete (/api/files/[id]) receipts
    api/export/           Downloads: transactions (any filter of the transactions page), balances, a workbook,
                          the audit log and a full backup
    api/import/backup/    Check, add from or restore a backup
    api/search/ health/   The search palette and the health check
    api/avatar/ payees/picture/ workspaces/picture/   Pictures of people, payees and workspaces
  components/
    ui/                   Styled primitives (Base UI wrappers, Card with CardAction, Table, Calendar, ChoiceCards,
                          SegmentedControl…)
    form/                 Labelled react-hook-form fields; money-fields.tsx has currency, date and account pickers,
                          split-field.tsx a category or a split, card-fee-switch.tsx the card fee,
                          color-picker.tsx a row of colours
    layout/               App shell: AppSidebar (full-width header bar, sidebar beneath it that folds to an icon rail),
                          HeaderButtons (search, settings, fold), sidebar-state/-script (fold state,
                          set before paint, `collapsed:` variant), AppPage (title row in that bar + full-width
                          content), AsideLayout (content with a summary panel beside it), page-loading (loading
                          states), WorkspaceSwitcher (switch, add, sign out), NotHere (a page that isn't there, or is in
                          another workspace), CommandPalette, SkipLink, Logo, ThemeToggle
    notifications/        The sidebar count, those of other workspaces and the rows of the Notifications page;
                          the list itself is worked out in server/notifications.ts
    accounts/ transactions/ bills/ recurring/ rates/ budget/ goals/ reports/ audit/ settings/ dashboard/ files/ auth/
                          Screens' building blocks (dialogs, forms, lists); bills = open bills and invoices;
                          transactions/ has the search and filter controls, the tag picker and the add dialog;
                          settings/ also has the categories, payees, tags and rules
    charts/               bar-chart.tsx (bars per period), line-chart.tsx (lines over days with crosshair,
                          keyboard steps), category-bars.tsx (ranked bars per category or payee), all built from
                          chart-parts.tsx (legend, axis, gridlines, tooltip, table view, ShareBar)
    workspace.tsx (which workspace is open and what the person may do there: useCanEdit, EditOnly), workspace-mark.tsx,
    money.tsx (Money, MoneyList, Delta), key-figure.tsx, stat-tile.tsx, meter-bar.tsx (MeterBar, ProgressRow),
    header-search.tsx, filters.tsx (the Filters button and its fields), filter-chips.tsx, missing-rates.tsx, card-link.tsx, row-link.tsx, disclosure.tsx, pager.tsx, segmented-nav.tsx,
    period-switcher.tsx, link-select.tsx (a choice in the header, kept in the URL), payee-avatar.tsx, tag-chip.tsx
  config/                 site.ts (name, locale), nav.ts (sidebar groups and settings menu), routes.ts (auth routes)
  db/                     Drizzle client; schema/ has auth.ts, ledger.ts (accounts, entries, postings, recurring,
                          budgets, goals…), audit.ts (the audit log), files.ts (uploaded receipts),
                          workspace.ts (workspaces, members, dashboards) and app.ts (settings of the whole installation)
  lib/                    Shared, side-effect free: money.ts, ledger.ts, recurring.ts (schedules), accounts.ts, dates.ts, labels.ts,
                          schemas.ts (zod), files.ts (upload rules), tags.ts (tag colours), entry-filters.ts
                          (transactions URL filters), ranges.ts (chart periods), upcoming.ts (how far ahead Upcoming looks), chart-scale.ts (axis steps),
                          percent.ts (shares), format.ts (how dates and amounts are written), csv.ts (exports),
                          getting-started.ts (dashboard first steps), workspaces.ts (roles, colours, what a new one starts with),
                          square-picture.ts (a chosen picture made small, in the browser), plus auth, session, logger, monitoring, utils
  server/                 Server-only: queries/ (reads) and service/ (writes), one file per subject; actions.ts and
                          the other *-actions.ts (Server Actions); audit.ts (every write goes through it), backup.ts,
                          exports.ts, notifications.ts, rate-sync.ts, workspaces.ts (who can open what, invitations, handing over),
                          setup-parts.ts (adding categories, payees, tags and rules from elsewhere),
                          picture-response.ts (serving payee and workspace pictures),
                          open-for.ts (the same check for API routes), format.ts (the format of who opens the page),
                          sign-up.ts, files.ts and s3.ts (receipt storage), jobs.ts and redis.ts
  test/                   The in-memory database for the tests, and people and workspaces to fill it with
  env.ts                  Validated environment variables (build fails on a missing one)
  proxy.ts                Sends signed-out visitors to sign-in
```

## Conventions

One more rule, about the component kit, is in the [README](../README.md#development).

- **Imports.** Import UI components by path (`@/components/ui/button`); there is no barrel file, which keeps dev compiles fast.
- **Styling.** Use the design tokens from `globals.css` so dark mode works without extra classes: `bg-canvas` (the frame: page background, header and sidebar), `bg-background` (cards, inputs), `border-card-border` + `shadow-card` (cards), `bg-nav-hover` / `bg-nav-active` (navigation rows), `text-muted-foreground`, `border-border`, `bg-primary` (orange), `bg-success`… Merge classes with `cn()`.
- **Page titles.** A page about one item puts its name in the browser tab: `generateMetadata` with `itemTitle` from `server/page-title.ts`.
- **New page.** Add the route under `src/app/(app)`, wrap it in `<AppPage title actions>` (its title and actions go in the header bar; a page inside a section passes `section`, so the header keeps the section's name and the title opens the content; content runs the full width, so cap only things like forms, e.g. `max-w-3xl`) and call `requireFinance()` first (`requireRole("editor")` if the page is only there to change something, `requireSession()` if it is not about the books). Give its folder a `loading.tsx` that re-exports a fallback from `components/layout/page-loading.tsx`: a loading state only covers the page in its own folder, and without one the dev server reports "uncached data during prerendering or a navigation". Add a sidebar entry in `src/config/nav.ts` and the path to the `proxy.ts` matcher (the proxy only checks that a cookie exists).
- **Request data.** Anything that reads the session, cookies or headers must render inside `<Suspense>` (Cache Components). Pages, layouts and components read the session with `getCurrentSession()` / `requireSession()` (a private cache, so the signed-in UI is part of each route's prefetched shell); Server Actions and Route Handlers read it fresh with `getSession()`. Read the clock only after `await io()` (as `requireFinance()` does for `today`).
- **Shared building blocks.** Reach for these before writing markup by hand, so every page looks and behaves the same:
  - *Card headers:* title and description in `CardHeader`; a link, button, menu or total goes in `<CardAction>` (top right, aligned with the title). "See all" links are `<CardLink href>`.
  - *Numbers:* a headline figure is `<KeyFigure label value note>` (`size="lg"` for a page's main one); a row of them is `<StatTile>`s. A change is `<Delta value good="up|down">`, coloured by what it means. Percentages come from `percentOf()` in `lib/percent.ts`.
  - *Dates and amounts:* everyone chooses how these are written, so never write one by hand (`Intl`, `toFixed`, a fixed "0.00"). Use the format of the person looking: `await getFormat()` in a Server Component, or `use(getFormat())` when it isn't async; `useFormat()` in a Client Component; `currentFormat()` for messages from schemas and services. It has `money`, `date`, `shortDate`, `percent`, `rate`, `count` and more (`lib/format.ts`). Fill a field with `format.input(value)` and read it with `parseAmount`, which takes a point or a comma. Exports always use `standardFormat`.
  - *Bars:* progress towards a target (budget, goal) is `<MeterBar>` on a track, or `<ProgressRow>` with its name and "€x of €y"; the tones are `primary` (spending, savings), `secondary` (income), `over` and `reached`. A size compared with others is a `<ShareBar>` (no track). Charts use `chart-1` for spending and `chart-2` for income.
  - *Switches:* options that are pages are a `<SegmentedNav>` of links on the page background; options that change what a card shows are a `<SegmentedControl>` (or `Tabs` when each has its own panel); a few options in a form are `<ChoiceCards>`. All three handle the keyboard.
  - *Lists and layout:* a list row that opens something is a `<RowLink>`; a page with a summary panel is `<AsideLayout aside>`; show-and-hide is `<Disclosure>`; a total that leaves out currencies without a rate shows `<MissingRates>`.
- **Add transaction.** The dialog lives once in the app layout (`components/transactions/add-transaction.tsx`, which also loads its accounts, categories, payees and tags). Open it with `<AddTransactionButton request={…}>` (a kit Button), `<AddTransactionTrigger>` (a plain button with its own look) or `openAddTransaction(request)`; `request` sets the type, a bill or invoice (`unpaid`), starting values (`flowDefaults`, e.g. `refundDefaults(entry)`) and a line under the title. Don't link to an add page: there is none.
- **Link buttons.** `<Button render={<Link href=… />}>` renders a styled link, not a button; any other non-button element in `render` needs `nativeButton={false}`. A plain `<a download>` from a server component renders differently on the server and the client, so render file downloads from a client component.
- **Folded sidebar.** The fold state lives on `<html data-sidebar="collapsed">`, set by an inline script before the first paint. Style anything that changes with it through the `collapsed:` variant (e.g. `lg:collapsed:pl-16`), not through React state, so a page that loads folded never flashes open.
- **Forms.** Use react-hook-form + a schema from `lib/schemas.ts` + the fields in `components/form/`. Show server errors with `<FormError>` and success with `useToast().success(…)`.
- **Mutations.** Server Actions live in `src/server/actions.ts`: they re-check the session, `safeParse` the input with the same schema, call `server/service` and return an `ActionResult` instead of throwing.
- **At the same time.** Two people, or two tabs, can save at once. `syncOpenings` locks the accounts a change touches and `lockDocument` a bill, so the second counts what the first did. Lock before reading a figure you are about to write back.
- **Every write has a name.** Services change the books through `change("goal.edit", (tx) => …)` from `src/server/audit.ts`, never through `db` directly: one transaction, and one line in the audit log. A new kind of change needs a name in `lib/audit.ts`. A new finance table needs the `"Audit"` trigger in its migration (copy it from `0000_initial.sql`) and its columns in `auditFields` (`lib/audit-describe.ts`). Tests fail when any of these is forgotten.
- **No answer.** A Server Action that never reaches the server (no connection, or a page from before an update) rejects instead of returning a result. `components/layout/connection-errors.tsx` and `app/error.tsx` tell the person, so an action needs no `catch` for it; only make sure a pending state you set yourself is cleared with `.finally(…)`.
- **Destructive actions.** Wrap them in `<ConfirmDialog>`. Return `false` from `onConfirm` to keep it open on failure.
- **Errors and logs.** Report with `captureException()` from `@/lib/monitoring`, and log with `logger` from `@/lib/logger`. Never import a vendor SDK directly.

## Tests

`npm test` runs everything: amounts, goals, exchange rates, bank files, the audit log, backups and sign-up, next to the money paths. Tests sit beside the code (`src/**/*.test.ts`) and use the real schema on an in-memory Postgres (`src/test/db.ts`), so they need no database.

`server/figures.test.ts` keeps random books in the app and in a simple model of its own, and compares every figure the pages show. For a longer run:

```bash
FIGURES_BOOKS=20 FIGURES_SEED=500 npx vitest run src/server/figures.test.ts
```

## Database changes

1. Change the schema in `src/db/schema/`.
2. Run `npm run db:generate` to create a migration in `drizzle/`.
3. Run `npm run db:migrate` to apply it, and commit both.

Triggers and functions are written by hand in the migration, because drizzle-kit doesn't manage them. `npm run db:push` skips them, so don't use it on a new database.
