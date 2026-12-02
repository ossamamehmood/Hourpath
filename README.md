# HourPath

**Every hour has a path.** Time tracking for agencies, studios and remote teams.

Live: **https://hourpath.vercel.app** · App: **https://hourpath.vercel.app/app**

HourPath is one web product: a marketing site and a full application. Start a timer, pick the client and project, and every hour lands in the right timesheet, budget and client report. No install, no monitoring agent.

## What's inside

- Live timer (pause, resume, switch, continue) that survives refreshes and network drops
- Manual entries, timesheets (day/week/month), weekly submit and approve
- Clients, projects with rates, budgets and deadlines, tasks
- Seven roles from owner to client viewer, enforced on the server and in the database
- Dashboard, reports, CSV and PDF export
- Read-only client report links with password, expiry and revocation
- Optional, consent-based browser screen capture, encrypted at rest

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Motion · GSAP · Lenis · Postgres (Neon) with Row Level Security · Resend · Vercel

## Develop

```bash
npm install
npm run dev          # http://localhost:3000, uses an in-process Postgres when DATABASE_URL is unset
npm run check        # typecheck + lint + unit tests
npm run build:app && CHROME_PATH=/usr/bin/google-chrome npm run test:e2e
```

## Deploy

Push a branch → preview. Merge to `main` → production. Migrations run during the build. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Documentation

| Topic | Document |
|---|---|
| Product | [PRODUCT_SPEC](docs/PRODUCT_SPEC.md), [KNOWN_LIMITATIONS](docs/KNOWN_LIMITATIONS.md), [CHANGELOG](docs/CHANGELOG.md) |
| Brand | [BRAND_STRATEGY](docs/BRAND_STRATEGY.md), [BRAND_IDENTITY](docs/BRAND_IDENTITY.md), [LOGO_GUIDELINES](docs/LOGO_GUIDELINES.md), [COLOR_AND_TYPOGRAPHY](docs/COLOR_AND_TYPOGRAPHY.md), [BRAND_ASSETS](docs/BRAND_ASSETS.md), [BRAND_NAME_CLEARANCE](docs/BRAND_NAME_CLEARANCE.md) |
| Design | [DESIGN_SYSTEM](docs/DESIGN_SYSTEM.md), [MOTION_DESIGN_GUIDELINES](docs/MOTION_DESIGN_GUIDELINES.md), [VISUAL_REFERENCE_ANALYSIS](docs/VISUAL_REFERENCE_ANALYSIS.md), [DESIGN_INTELLIGENCE_INTEGRATION](docs/DESIGN_INTELLIGENCE_INTEGRATION.md) |
| Research | [COMPETITIVE_RESEARCH](docs/COMPETITIVE_RESEARCH.md) |
| Engineering | [ARCHITECTURE](docs/ARCHITECTURE.md), [DATABASE_SCHEMA](docs/DATABASE_SCHEMA.md), [API_DESIGN](docs/API_DESIGN.md), [SECURITY](docs/SECURITY.md), [TESTING](docs/TESTING.md), [DEPLOYMENT](docs/DEPLOYMENT.md) |
| Monitoring | [SCREENSHOT_AND_MONITORING_LIMITATIONS](docs/SCREENSHOT_AND_MONITORING_LIMITATIONS.md) |
