# Testing

```bash
npm run check      # typecheck + lint + unit tests
npm test           # unit tests (Vitest + PGlite)
npm run test:e2e   # browser tests (Playwright); builds must exist: npm run build:app first
```

On machines without Playwright's bundled browser, point it at Chrome: `CHROME_PATH=/usr/bin/google-chrome npm run test:e2e`. To run e2e against a deployment: `E2E_BASE_URL=https://hourpath.vercel.app npm run test:e2e`.

## Unit tests (`tests/unit`)

They run against **PGlite**, a real Postgres engine, with the real migrations, RLS and app role.

| Area | What's verified |
|---|---|
| Migrations | Apply cleanly, idempotent |
| Accounts | Sign-up, duplicate email, wrong password, login; email verification single-use; password reset single-use and old password rejected; login rate limiting |
| Timer | Start/pause/resume/stop; server timestamps; retry with same request id returns same entry; state survives "refresh"; double stop is a no-op; second timer refused unless switching; switch can't overlap; 24h cap |
| Manual entries | Overlap refused; duplicate request id; end before start; > 24h; future end; back-to-back allowed; edit keeps duration |
| Isolation | Other workspace can't be loaded; raw SQL can't see other clients/entries/users; forged insert into another workspace rejected by RLS |
| Permissions | Members can't manage clients or view others' time; rates hidden; freelancers limited to assigned projects |
| Invitations | Bound to invited email; single use; deactivation removes access |
| Calculations | Totals, billable split, amount = hours × rate; members see only their own; approval locks the week for members, managers can correct |
| Client links | Password required and checked; only scoped client's entries; members/amounts hidden when configured; unknown token; revocation |
| Captures | Refused when disabled or no running timer; interval enforced; encrypted at rest; decrypts for viewer |

Result on the final build: **15/15 passing**.

## End-to-end (`tests/e2e/journey.spec.ts`)

A real browser against a production build:

1. Sign up → onboarding → workspace dashboard.
2. Protected page redirects to login; wrong password shows an error; correct password returns to the page.
3. Create client and project (rate + hour budget); start timer, reload (timer still running, description kept), pause, resume, stop; add a manual entry; overlapping entry refused; report shows project and billable amount; CSV and PDF downloads; create a password-protected client link; open it signed out, wrong password refused, correct password shows the entry; `X-Robots-Tag: noindex`.

Result: **3/3 passing** (desktop Chrome).

## Manual checks done

- Marketing page reviewed in screenshots at 1440px and 390px (a mobile overflow bug was found and fixed).
- Light/dark: tokens per theme; chart palette validated separately for each.

## Not yet automated

Email delivery (needs Resend), cross-browser runs (Firefox/Safari), screen capture (needs a real screen-share prompt), load testing, automated accessibility audits (axe).
