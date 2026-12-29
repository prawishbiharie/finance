# Working on Finance

The rules for AI coding tools, and for anyone else who changes the code. [Development](docs/development.md) has the structure and conventions, [How it works](docs/how-it-works.md) explains the ledger and every page.

## Money

- A wrong amount on screen is the most serious bug this app can have. Check the figures after every change that touches them.
- Every transaction balances: debits equal credits. Write to the books only through `src/server/service/`.
- Every change to the books goes through `change()` from `src/server/audit.ts`, so it is in the audit log.
- Calculate with `src/lib/money.ts`, never with floating-point numbers.

## Screens

- Search, filters, sorting and page buttons go in the app header (`actions` of `AppPage`), never inside a card or table. All filters are behind the one Filters button.
- Actions on a row go in its ⋯ menu.
- Overview pages show one list with columns, not a grid of cards.
- Colours have a meaning: orange can be clicked, green is money in or on track, red needs fixing, amber needs watching. Everything else is neutral.
- Keep every component in `components/ui/` and `components/form/`, even when no page uses it yet.
- Keep it simple: no extra options, cards or explanations that nobody asked for.

## Next.js

This version is newer than most AI tools know. Read the guide for your topic in `node_modules/next/dist/docs/` before writing Next.js code, and follow its deprecation notices.

## Before a change is done

These all have to pass:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

A person reviews and approves every step.
