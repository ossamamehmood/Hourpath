# Architecture

```
Browser ──► Vercel (Next.js 16, App Router, Node runtime)
              ├─ /                 marketing (static, prerendered)
              ├─ /login … /invite  auth pages (dynamic)
              ├─ /app/[ws]/…       application (server components + server actions)
              ├─ /r/[token]        public client report (dynamic, noindex)
              ├─ /api/w/[ws]/…     captures upload/view, CSV/PDF export
              └─ /api/cron/…       daily retention job (Vercel Cron)
                     │
                     ▼
              Neon Postgres (via Vercel Marketplace)      Resend (email, via Vercel Marketplace)
```

Only GitHub, Vercel and services added through the Vercel dashboard are used.

## Key decisions

| Decision | Why |
|---|---|
| One Next.js app for site and app | One repo, one deploy, shared design system |
| `/app` path instead of `app.` subdomain | No custom domain; one host keeps cookies simple (`__Host-` session cookie) |
| Server components + server actions | No separate API to secure; every mutation re-checks session, membership and role on the server |
| Previous rendering model (Cache Components off) | Almost every app page is per-user; request-time rendering is simpler to keep correct |
| Neon Postgres instead of Supabase | Chosen by you; provisioned from Vercel |
| Hand-written SQL, no ORM | Full control of per-transaction security settings (RLS); same code runs on Neon (postgres.js) and PGlite (tests, local dev) |
| Custom auth (scrypt + DB sessions) | No extra service; sessions are revocable; tokens stored hashed |
| Postgres-backed rate limiting | Works across serverless instances without Redis |
| Screenshots encrypted in Postgres | No extra storage service; deletable; see monitoring doc |

## Code map

```
db/migrations/         SQL migrations (schema, constraints, RLS, app role)
scripts/migrate.mjs    Applies migrations at build time when DATABASE_URL exists
src/server/db/         Driver layer (postgres.js / PGlite) and RLS context (withUser / withSystem)
src/server/auth/       Sessions
src/server/services/   Business logic: auth, workspace, time, reports, share, screenshots, audit, notifications
src/server/*.ts        crypto, vault (AES-GCM), email (Gmail/SMTP or Resend), rate limit, export (CSV/PDF), request helpers
src/app/(marketing)/   Landing, privacy, terms
src/app/(auth)/        Sign up, sign in, reset, verify, invites
src/app/app/           The application and its server actions (actions.ts)
src/app/r/[token]/     Public client report
src/components/ui/     Design system components
src/components/app/    Application components (timer, pickers, charts…)
src/components/marketing/  Landing page sections and motion
tests/unit/            Vitest against PGlite (real Postgres engine)
tests/e2e/             Playwright browser journeys
```

## Request flow (mutation)

1. Form posts to a server action (`src/app/app/actions.ts`); Next.js checks the Origin header.
2. Input is validated with Zod.
3. `inWorkspace(slug, fn)` loads the session, opens a transaction as `hourpath_app`, sets `hp.user_id` and `hp.workspace_ids` for RLS, loads the membership and role.
4. The service checks the role permission and performs the change; constraint violations become friendly messages.
5. Sensitive actions write an audit event; the page is revalidated.

## Time zones

Timestamps are stored as `timestamptz` (UTC). The server clock (`now()`) sets timer starts and stops. Days and weeks are computed in SQL in the workspace's time zone. Manual entries are typed in the browser's local time and sent with the UTC offset for that date (DST-safe).
