# Deployment

HourPath deploys with Vercel from GitHub. GitHub is the source of truth.

## Current setup

| Component | Value |
|---|---|
| GitHub repository | `ossamamehmood/Hourpath` |
| Vercel project | `hourpath` (team: ossamamehmood's projects) |
| Framework preset / Node | Next.js / 24.x |
| Production branch | `main` |
| Production URL | https://hourpath.vercel.app (no custom domain planned) |
| Build command | `npm run build` = `node scripts/migrate.mjs && next build` |
| Cron | `vercel.json`: `/api/cron/retention` daily at 03:17 UTC |

## How deploys happen

| Event | Result |
|---|---|
| Push or merge to `main` | Production deploy |
| Push to another branch | Preview deploy (`hourpath-git-<branch>-…vercel.app`) |
| Pull request | Preview deploy linked on the PR |

Preview URLs are protected by Vercel Authentication. The production URL is public.

## Environment variables

| Name | Where | Set by | Purpose |
|---|---|---|---|
| `DATABASE_URL` (+ `DATABASE_URL_UNPOOLED`) | all | Neon integration | Postgres connection |
| `RESEND_API_KEY` | all | Resend integration | Sending email |
| `EMAIL_FROM` | production | you (optional) | Sender, e.g. `HourPath <hello@yourdomain>` after verifying a domain in Resend |
| `AUTH_SECRET` | production, preview | set | HMAC for hashed IPs |
| `SCREENSHOT_ENCRYPTION_KEY` | production, preview | set | AES-256 key for captures. **Never rotate without a migration**: old captures become unreadable |
| `CRON_SECRET` | production | set | Authorises the daily cron |
| `NEXT_PUBLIC_APP_URL` | production | set | `https://hourpath.vercel.app`, used in email and share links |

## Database migrations

`scripts/migrate.mjs` runs at the start of every build when `DATABASE_URL` exists. It applies new files in `db/migrations/` in order, inside transactions with an advisory lock, and records them in `hp_migrations`. With Neon's preview branching, previews migrate their own branch, not production.

To add a migration: create `db/migrations/000N_description.sql`, run `npm test` (applies it to PGlite), commit, open a PR, check the preview, merge.

## Working rules

1. Branch from `main`, open a PR, review the preview.
2. Merge when the preview and checks pass. Merging deploys production.
3. Bad deploy: Vercel → Deployments → previous deployment → **Instant Rollback**, then fix forward.

## Local development

```bash
npm install
npm run dev            # uses an in-process Postgres (PGlite) in .data/ when DATABASE_URL is unset
```

Emails print their links to the terminal when `RESEND_API_KEY` is unset.

## Health check

`GET /api/health` returns status, environment, commit and server time.

## Preview databases (Neon branches)

Each preview deployment gets its own Neon branch, a copy of the production
database, so preview builds and their migrations never touch real data. The
free Neon plan allows 10 branches in total, including `main`.

- Dependabot branches don't get Vercel previews (`git.deploymentEnabled` in
  `vercel.json`); GitHub Actions still runs the full test suite on them.
- After a pull request is merged, delete its preview branch in the Neon
  console (Branches, then Clean up branches, then Delete all Preview
  branches). `main` is never selected by that action.
- If a preview fails with "Resource provisioning failed", the branch limit
  has been reached: clean up as above.

## Check the live version after every release

GitHub sometimes delivers a push notification to Vercel late. On December 2, a delayed notification for an older commit deployed after a newer one and quietly put production back a version. After each merge, open `/api/health` and check `commit` is the merge commit. If it isn't, redeploy that commit (Vercel → Deployments, or the API with `gitSource.sha`).

## Releasing the Windows app

1. Bump the version in `desktop/package.json`, `desktop/src-tauri/Cargo.toml`, `desktop/src-tauri/tauri.conf.json` and `src/lib/desktop.ts`.
2. Merge to `main` and wait for the "Desktop app" workflow to pass.
3. On GitHub, open Releases → Draft a new release. Type the tag `desktop-vX.Y.Z` (choose "Create new tag on publish", target `main`), give it any title and click Publish. About 20 minutes later the workflow has built, tested and attached `HourPath-Setup-x64.exe` and `SHA256SUMS.txt`, and `/download` points at it. (Pushing the tag from git does the same.)

