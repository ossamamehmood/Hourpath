# HourPath

**Every hour has a purpose.**

HourPath is a project-based time-tracking SaaS for agencies, studios, remote teams and freelancers. One web product with two experiences:

| Experience | Planned domain | Status |
|---|---|---|
| Marketing website | `hourpath.com` | Proposed, not yet verified |
| Web application | `app.hourpath.com` | Proposed, not yet verified |

> Status: **Milestone 1, foundation.** This repo currently holds the deployment skeleton only. Nothing here is production-ready yet.

## Stack

- Next.js (App Router) + React + TypeScript
- Tailwind CSS
- Supabase (Auth, Postgres, RLS, Storage), coming in Milestone 3
- Hosted on Vercel, deployed from GitHub

## Local development

Requirements: Node.js 20 or newer, npm.

```bash
npm install
npm run dev        # http://localhost:3000
npm run lint
npm run build      # production build check
```

Health check: `GET /api/health`

## Deployment workflow

GitHub is the source of truth. Vercel deploys automatically.

| Action | Result |
|---|---|
| Push or merge to `main` | Production deployment |
| Push any other branch | Preview deployment |
| Open a pull request | Preview deployment with a URL posted on the PR |

Rules:

1. Do feature work on a branch (`feat/...`, `fix/...`).
2. Open a pull request and review the preview URL.
3. Merge into `main` only when the preview looks right.
4. Never commit secrets. Environment variables live in Vercel project settings; see `.env.example` for the names.

## Project structure

```
src/app/            Next.js routes (marketing site + app, split later)
src/app/api/        Route handlers
public/             Static assets
docs/               Product, brand, design and engineering docs (added per milestone)
```

## Roadmap

1. Foundation: repo, Vercel, research, architecture, design system base
2. Brand and marketing website
3. Authentication and workspaces
4. Core app: clients, projects, tasks, timer, timesheets
5. Reporting and client share links
6. Security and quality
7. Production deployment and domains
