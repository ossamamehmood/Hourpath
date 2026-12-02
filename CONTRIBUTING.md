# Contributing to HourPath

Thanks for helping. A few things keep the codebase dependable.

## Set up

```bash
npm install
npm run dev     # http://localhost:3000, with an embedded Postgres
```

No database or accounts needed for local work. Sign up on your local copy and you're in.

## Before you open a pull request

```bash
npm run check                          # types, lint, unit tests
npm run build:app && npm run test:e2e  # end-to-end and security tests
```

CI runs the same checks on every pull request.

## House rules

- **Every query goes through `withUser` or `withSystem`** (`src/server/db/context.ts`). They switch to the restricted database role and set the Row Level Security scope. Never use a raw connection.
- **Check permissions on the server.** `src/lib/roles.ts` hides buttons in the UI, but only server-side checks count.
- **Validate input with Zod** in the server action or route handler, including bound action arguments, which come back from the browser.
- **Schema changes are new files** in `db/migrations/`. Never edit a migration that has shipped.
- **Write like a person.** Interface copy is short, plain and specific. See [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md).
- **Respect reduced motion** and keyboard focus in anything you animate or build.

## Updating the README screenshots

They're generated from the real app with fictional sample data. See the header of [`tests/visual/screenshots.spec.ts`](tests/visual/screenshots.spec.ts) for the one command to rerun.
