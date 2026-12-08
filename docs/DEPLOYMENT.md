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

Only `main` deploys (`git.deploymentEnabled` in `vercel.json`). Branches and pull requests don't get preview builds, because the free plan allows 100 deployments a day and every push used to make one. Pull requests are checked by GitHub Actions instead (typecheck, unit, end-to-end, layout audit), and each release ships as one pull request, so one merge is one deployment.

## Environment variables

| Name | Where | Set by | Purpose |
|---|---|---|---|
| `DATABASE_URL` (+ `DATABASE_URL_UNPOOLED`) | all | Neon integration | Postgres connection |
| `SMTP_USER`, `SMTP_PASS` | production | you | Sending email through Gmail with an app password. No domain needed |
| `SMTP_HOST`, `SMTP_PORT` | production | you (optional) | Another SMTP server. Defaults to `smtp.gmail.com` and `465` |
| `RESEND_API_KEY` | all | Resend integration (optional) | Sending email through Resend instead. Needs a verified domain to reach anyone but you. Wins over SMTP when both are set |
| `EMAIL_FROM` | production | you (optional) | Sender, e.g. `HourPath <hello@yourdomain>`. With Gmail it defaults to `HourPath <SMTP_USER>` |
| `AUTH_SECRET` | production, preview | set | HMAC for hashed IPs |
| `SCREENSHOT_ENCRYPTION_KEY` | production, preview | set | AES-256 key for captures. **Never rotate without a migration**: old captures become unreadable. Workspace backups use a key derived from it unless `BACKUP_ENCRYPTION_KEY` is set |
| `BACKUP_ENCRYPTION_KEY` | production (optional) | you | Own key for `.hourpath` backups (32 bytes, base64). Changing it, or the screenshot key when this isn't set, makes older backups unreadable |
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

Emails print their links to the terminal when no email provider is set.

## Health check

`GET /api/health` returns status, environment, commit and server time.

## Preview databases (Neon branches)

Each preview deployment gets its own Neon branch, a copy of the production
database, so preview builds and their migrations never touch real data. The
free Neon plan allows 10 branches in total, including `main`.

- Dependabot branches don't get Vercel previews (`git.deploymentEnabled` in
  `vercel.json`); GitHub Actions still runs the full test suite on them.
- Neon (through Vercel) only deletes a preview copy once Vercel deletes the
  branch's last preview deployment, which can take months. So
  `.github/workflows/neon-cleanup.yml` deletes `preview/<branch>` as soon as
  its pull request closes, and once a day sweeps any preview copy whose git
  branch no longer exists. It never touches `main` or branches without the
  `preview/` prefix (such as `backup-before-1-0`). It needs the repository
  secret `NEON_API_KEY` (Neon console, Account settings, API keys).
- If a preview still fails with "Resource provisioning failed", the branch
  limit has been reached: run the "Clean up preview databases" workflow from
  the Actions tab, or in the Neon console use Branches, then Clean up
  branches, and tick only the `preview/...` rows.

## Check the live version after every release

GitHub sometimes delivers a push notification to Vercel late. On December 2, a delayed notification for an older commit deployed after a newer one and quietly put production back a version. After each merge, open `/api/health` and check `commit` is the merge commit. If it isn't, redeploy that commit (Vercel → Deployments, or the API with `gitSource.sha`).

## Releasing the desktop apps (Windows and Mac)

Nothing to do by hand. Every time the "Desktop app" workflow passes on `main`, it publishes the installers as the release `desktop-v<version>` (from `desktop/package.json`): it creates the release the first time and refreshes the files after that. Every "Download for Windows" or "Download for Mac" button links to `/download/windows` or `/download/mac`, which redirect to the newest installer, so a click downloads it straight away.

For a new version, bump it in `desktop/package.json`, `desktop/src-tauri/Cargo.toml`, `desktop/src-tauri/tauri.conf.json` and `src/lib/desktop.ts`, then merge.

Automatic updates need the repository secret `TAURI_SIGNING_PRIVATE_KEY` (GitHub → Settings → Secrets and variables → Actions). With it, each release also carries signed update packages and `latest.json`, and the app's "Check for updates" installs new versions by itself. Without it, builds still pass and the app falls back to opening the download page.
