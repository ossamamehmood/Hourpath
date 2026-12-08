<a href="https://hourpath.vercel.app">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.png" />
    <img alt="HourPath: every hour has a path. Project time tracking for agencies, studios and remote teams." src="docs/assets/banner-light.png" width="100%" />
  </picture>
</a>

<p align="center">
  <a href="https://hourpath.vercel.app"><b>Open the app</b></a>
  &nbsp;·&nbsp;
  <a href="#the-film">Film</a>
  &nbsp;·&nbsp;
  <a href="#a-look-inside">Screenshots</a>
  &nbsp;·&nbsp;
  <a href="#run-it-locally">Run it locally</a>
  &nbsp;·&nbsp;
  <a href="docs/">Docs</a>
  &nbsp;·&nbsp;
  <a href="SECURITY.md">Security</a>
</p>

<p align="center">
  <a href="https://github.com/ossamamehmood/Hourpath/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/ossamamehmood/Hourpath/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://hourpath.vercel.app"><img alt="Deployed on Vercel" src="https://img.shields.io/badge/deployed%20on-Vercel-0b0c0a?logo=vercel&logoColor=white" /></a>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-0b0c0a?logo=nextdotjs&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-2f74d8?logo=typescript&logoColor=white" />
  <img alt="Postgres with Row Level Security" src="https://img.shields.io/badge/Postgres-Row%20Level%20Security-0f9384?logo=postgresql&logoColor=white" />
</p>

---

Start a timer, pick the client and project, and every hour lands in the right timesheet, budget and client report. HourPath is a website and a full web app, plus optional Windows and Mac apps for teams that want the timer in the tray, screenshots of every screen and activity levels. Nothing is recorded that a workspace hasn't switched on.

## The film

<a href="public/film/hourpath-film.mp4">
  <img alt="HourPath film: a tracked hour goes from the timer to the budget to the client's report. Click to watch with sound." src="docs/assets/hourpath-film-teaser.gif" width="100%" />
</a>

<p align="center"><a href="public/film/hourpath-film.mp4"><b>Watch the film with sound</b></a> (54 seconds, with captions)</p>

## A look inside

> Screenshots use fictional sample data (Northwind Studio and its clients). They're generated from the real app by [`tests/visual`](tests/visual/screenshots.spec.ts), so they always match what ships.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/dashboard-dark.png" />
  <img alt="Dashboard: a running timer, team totals for today, this week and this month, a 14-day billable chart, and who is tracking right now." src="docs/assets/screens/dashboard-light.png" />
</picture>

<p align="center"><sub><b>Dashboard.</b> The running timer, team totals, a 14-day billable split and who's tracking right now.</sub></p>

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/time-dark.png" />
        <img alt="Time page with the live timer and the week's entries grouped by day." src="docs/assets/screens/time-light.png" />
      </picture>
      <p><b>Time.</b> One timer, keyboard shortcut, and the week's entries by day. Pause, resume, switch or add time you forgot.</p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/reports-dark.png" />
        <img alt="Reports page with filters, totals and hours by project." src="docs/assets/screens/reports-light.png" />
      </picture>
      <p><b>Reports.</b> Filter by period, client, project or person. Group six ways, then export CSV or PDF.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/projects-dark.png" />
        <img alt="Projects list with clients, tracked hours, budget bars and billable value." src="docs/assets/screens/projects-light.png" />
      </picture>
      <p><b>Projects.</b> Rates, budgets and deadlines. Budget bars warn you before a project runs over.</p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/client-report-dark.png" />
        <img alt="Read-only client report showing totals, hours by week, by project and by person." src="docs/assets/screens/client-report-light.png" />
      </picture>
      <p><b>Client reports.</b> A read-only link your client opens without an account. Optional password and expiry, revoke any time.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/timesheets-dark.png" />
        <img alt="Timesheets grid by person and day." src="docs/assets/screens/timesheets-light.png" />
      </picture>
      <p><b>Timesheets.</b> Day, week and month views. People submit their week, leads and managers approve it.</p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/team-dark.png" />
        <img alt="Team page listing members, roles and rates." src="docs/assets/screens/team-light.png" />
      </picture>
      <p><b>Team.</b> Seven roles, per-person rates, and invite links you can send any way you like.</p>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="30%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screens/mobile-dark.png" />
        <img alt="HourPath on a phone, showing the dashboard and timer." src="docs/assets/screens/mobile-light.png" />
      </picture>
    </td>
    <td width="70%" valign="middle">
      <h3>Works on your phone</h3>
      <p>Every screen is responsive, and the timer keeps running across tabs, reloads and flaky connections. Start it on your laptop and stop it from your phone.</p>
      <h3>Light and dark</h3>
      <p>Follows your system setting, or pick one. Every screenshot above switches with your GitHub theme.</p>
    </td>
  </tr>
</table>

## What it does

**Track**
- Live timer with pause, resume, switch and continue. It survives refreshes and network drops, and it syncs across tabs.
- Manual entries with overlap protection: two entries for one person can never overlap.
- `Ctrl` + `.` starts and stops the timer from anywhere on the Time page.

**Organise**
- Clients, projects and tasks, with rates, budgets (hours or money) and deadlines.
- Billable and non-billable work, with rates resolved per project, per person or per workspace.

**Review and bill**
- Dashboard, timesheets with weekly submit and approve, and reports grouped by project, client, person, task, day or week.
- CSV export that spreadsheet apps can't be tricked into running as formulas, plus a print-ready PDF.
- Client share links with optional password, expiry date and one-click revoke.
- Install on your phone from the browser: home-screen icon, full screen, shortcuts to the timer and timesheet, offline page.
- Invoices from tracked time: ready-to-bill list, editable drafts, numbering, tax and discount, PDF, paid and overdue tracking, and locked billed time.
- Budget alerts at 80% and 100%, reminders for timers left running, and an optional automatic stop.
- Email templates for every notification, plus a weekly client digest and Friday timesheet reminder (switch on with a Gmail app password, no domain needed, or Resend).
- Client portal for clients you invite: live hours, people, bills and budgets, a read-only timesheet, weekly sign-off, and comments on any 10-minute slot (including asking for time to be removed).

**Your data**
- Encrypted workspace backups: owners and admins download a `.hourpath` file that only HourPath can open (AES-256-GCM, server-held key). Edited files are refused.
- Restore a deleted workspace from its backup later, from Account or while signing up again. Only someone who was its owner or admin, with the same confirmed email, can restore it.
- A readable JSON copy too, for moving your data to other tools.

**Team**
- Nobody picks their own role. You choose it when you invite someone, and you can change it, remove access or hand over ownership any time. Invitations wait inside the app for people who signed up on their own.
- Seven roles, enforced on the server and again inside the database:

| Role | Can do |
|---|---|
| Owner | Everything, including deleting the workspace |
| Admin | People, settings and everything in the workspace |
| Project manager | Clients and projects, sees all time, approves timesheets |
| Team lead | Sees the team's time, manages tasks, approves timesheets |
| Employee | Tracks their own time on workspace projects |
| Freelancer | Tracks time only on assigned projects. Rates hidden |
| Client viewer | Client portal for one client: hours, slots and bills, weekly sign-off and slot comments. Can't track or edit time |

**Optional screenshots, activity and apps.** All off by default and switched on per workspace. In the browser, each person starts screen sharing themselves. The [desktop app](desktop/README.md) for Windows and Mac captures every screen at random times and can record activity levels (counts of keys and clicks, never which keys) and app names. Everyone sees what's recorded, can view their own screenshots, and can delete any 10-minute block if the workspace allows it. Captures are encrypted and deleted on a schedule. See [what it can and can't do](docs/SCREENSHOT_AND_MONITORING_LIMITATIONS.md).

**HourPath for Windows and Mac.** A tray (or menu bar) app with the same timer, sign-in through the browser, an idle prompt and an offline queue. Download it from [/download](https://hourpath.vercel.app/download) or [GitHub Releases](https://github.com/ossamamehmood/Hourpath/releases).

## How it's built

```mermaid
flowchart LR
  B["Browser<br/>React 19 · Tailwind 4"] -->|"Server Actions<br/>+ route handlers"| N["Next.js 16 on Vercel<br/>App Router"]
  N -->|"every query in a transaction<br/>SET LOCAL ROLE hourpath_app"| P[("Neon Postgres<br/>Row Level Security")]
  N -.->|optional| R["Resend<br/>email"]
  C["Vercel Cron<br/>daily"] -->|"retention + cleanup"| N
  S["Client<br/>(no account)"] -->|"/r/&lt;token&gt;"| N
```

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router, Server Actions), React 19, TypeScript (strict) |
| UI | Tailwind CSS 4, Motion, GSAP + ScrollTrigger, Lenis, Lucide icons |
| Type | Bricolage Grotesque (display), Geist Sans and Geist Mono, all self-hosted |
| Data | Postgres on Neon, hand-written SQL migrations, postgres.js. PGlite for local dev and tests |
| Validation | Zod 4 on every input, on the server |
| Exports | CSV and PDF (pdf-lib) |
| Hosting | Vercel: previews per branch, production on `main`, migrations during the build |
| Tests | Vitest (unit, real SQL against PGlite), Playwright (end-to-end, security baseline) |

## Security

Security is built into the data layer, not added on top.

- **Tenant isolation in the database.** Row Level Security is enabled and forced on every table. The app runs each query as a role that can't bypass it, so a bug in app code can't leak another workspace's data.
- **Accounts.** scrypt password hashing, database sessions that store only a hash of the token, `__Host-` cookies, and single-use hashed email tokens.
- **Abuse limits.** Rate limits on sign-in, sign-up, password reset, invitations, backups, share-link passwords and uploads.
- **Encrypted backups.** Workspace backups are sealed with AES-256-GCM using a key only the server holds, and authenticated end to end, so a changed or foreign file is refused.
- **Audited.** A full security review in 3.0 closed an open-redirect edge case, invite-email abuse and a missing-secret fallback. Findings are listed in [docs/SECURITY.md](docs/SECURITY.md#security-audit-30).
- **Headers.** A Content Security Policy that only allows this site, no framing, HSTS, nosniff, and a strict referrer policy.
- **Privacy.** IP addresses are only stored as keyed hashes. Share links are `noindex` and never cached.
- **Checked in CI.** A security test suite runs on every pull request, and the end-to-end journey fails on any CSP violation.

Found a problem? Please report it privately: see [SECURITY.md](SECURITY.md).

## Run it locally

You need Node 20.11 or newer. No database to install: without `DATABASE_URL`, the app uses an embedded Postgres (PGlite).

```bash
git clone https://github.com/ossamamehmood/Hourpath.git
cd Hourpath
npm install
npm run dev            # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run check` | Type check, lint and unit tests |
| `npm run build:app` | Production build (no migrations) |
| `npm run test:e2e` | End-to-end and security tests (run `build:app` first) |
| `npm run db:migrate` | Apply SQL migrations to `DATABASE_URL` |

Environment variables are listed in [`.env.example`](.env.example). Deployment is covered in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Project layout

```text
src/
  app/
    (marketing)/     landing page, privacy, terms
    (auth)/          sign up, sign in, reset, invites
    app/[ws]/        the workspace app: dashboard, time, timesheets, projects, clients, reports, team, settings
    r/[token]/       public, read-only client reports
    api/             health, exports, captures, cron
  components/        UI kit, app shell, timer, charts, marketing
  server/            auth, database access, services, exports
  lib/               roles and permissions, validation, formatting
db/migrations/       SQL schema, RLS policies, app role
tests/               unit, e2e, visual (README screenshots)
docs/                product, brand, design, engineering
desktop/             HourPath for Windows and Mac (Tauri 2: Rust core + React window)
```

## Documentation

| Topic | Read |
|---|---|
| Product | [Product spec](docs/PRODUCT_SPEC.md) · [Known limitations](docs/KNOWN_LIMITATIONS.md) · [Changelog](docs/CHANGELOG.md) |
| Engineering | [Architecture](docs/ARCHITECTURE.md) · [Database schema](docs/DATABASE_SCHEMA.md) · [API design](docs/API_DESIGN.md) · [Security](docs/SECURITY.md) · [Testing](docs/TESTING.md) · [Deployment](docs/DEPLOYMENT.md) |
| Brand | [Strategy](docs/BRAND_STRATEGY.md) · [Identity](docs/BRAND_IDENTITY.md) · [Logo](docs/LOGO_GUIDELINES.md) · [Color and type](docs/COLOR_AND_TYPOGRAPHY.md) · [Assets](docs/BRAND_ASSETS.md) · [Name clearance](docs/BRAND_NAME_CLEARANCE.md) |
| Design | [Design system](docs/DESIGN_SYSTEM.md) · [Motion](docs/MOTION_DESIGN_GUIDELINES.md) · [Visual references](docs/VISUAL_REFERENCE_ANALYSIS.md) · [Competitive research](docs/COMPETITIVE_RESEARCH.md) |
| Monitoring | [Screen capture: what it can and can't do](docs/SCREENSHOT_AND_MONITORING_LIMITATIONS.md) |

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: it covers the checks a pull request has to pass.

<br />

<p align="center">
  <a href="https://hourpath.vercel.app"><img alt="HourPath" src="public/brand/symbol-dark-on-light.svg" width="40" /></a>
  <br />
  <sub>Made for people who bill by the hour.</sub>
</p>
