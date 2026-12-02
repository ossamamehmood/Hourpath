# Deployment

HourPath is deployed with Vercel from GitHub. GitHub is the source of truth.

## Current setup

| Component | Value |
|---|---|
| GitHub repository | `ossamamehmood/Hourpath` |
| Vercel project | `hourpath` (team: ossamamehmood's projects) |
| Framework preset | Next.js |
| Node.js version | 24.x |
| Root directory | repo root |
| Build / install / output | Vercel defaults for Next.js |
| Production branch | `main` |
| Production URL | https://hourpath.vercel.app |
| Custom domains | Not connected yet (`hourpath.com`, `app.hourpath.com` proposed, availability not checked) |

## How deploys happen

| Event | Deployment |
|---|---|
| Push or merge to `main` | Production, aliased to `hourpath.vercel.app` |
| Push to any other branch | Preview, with a stable `hourpath-git-<branch>-...vercel.app` alias |
| Pull request | Preview, linked from the PR checks and Vercel bot comment |

Preview URLs are protected by Vercel Authentication (you must be logged in to Vercel with access to the team). The production domain is public.

## Working rules

1. Branch from `main` (`feat/...`, `fix/...`, `chore/...`).
2. Push and open a pull request.
3. Review the preview deployment.
4. Merge into `main` only when the preview is right. That merge deploys to production.
5. To undo a bad production deploy, use Instant Rollback in the Vercel dashboard, then fix forward on a branch.

## Environment variables

Names are listed in `.env.example`. Real values live only in Vercel:
Project, Settings, Environment Variables. Set them per environment (Production, Preview, Development).
`SUPABASE_SERVICE_ROLE_KEY` must never be prefixed with `NEXT_PUBLIC_`.

## Health check

`GET /api/health` returns status, environment, commit SHA and server time.
The home page footer also shows env, branch and commit, which makes it easy to confirm which build is live.
