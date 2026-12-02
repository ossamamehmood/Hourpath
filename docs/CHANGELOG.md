# Changelog

## 0.4.0 (December 2, 2026)

Phase 1 of the 1.0 plan: the web app, fixed and checked page by page.

### Fixed

- Screen capture in a background tab no longer saves black images or stops after a few minutes. Captures are scheduled from a background worker, frames are read straight from the screen stream, blank frames are rejected and retried, and the browser isn't decoding a video player the whole time.
- The project picker and menus open above the page, fully on screen, instead of being cut off by the timer card.
- Phone layouts: the Team page pushed its "Invite people" button off screen, and Reports and the dashboard scrolled sideways. Wide tables now scroll inside their own box.
- Buttons no longer squeeze below their label; panel headers wrap their action under the title on narrow screens.
- A hydration error on every app page while a timer was running (the live clock rendered a second apart on the server and in the browser).

### Added

- The running timer shows in the browser tab title, so it's visible from any tab.
- Tests: a capture test with a simulated screen that checks the saved image isn't blank, and a layout audit of every app page at phone and laptop sizes in both themes, now part of CI.
- Dependency updates combined into one tested change; Dependabot now opens one grouped PR a week.

## 0.3.0 (December 2, 2026)

Launch on Neon, a security pass, and the repository's public face.

### Added

- Production database on Neon (Vercel Marketplace, free plan), with separate database branches for preview deployments.
- `/api/health` reports database reachability, the RLS role in use and schema presence.
- Content Security Policy, plus Cross-Origin-Opener-Policy and Cross-Origin-Resource-Policy.
- Security end-to-end suite (headers, API auth and CSRF, share links, health output); the journey test fails on any CSP violation.
- CI on GitHub Actions (types, lint, unit, end-to-end, `npm audit`), Dependabot, issue and pull request templates.
- README with banner, light and dark screenshots generated from the real app (`tests/visual`), architecture diagram; `SECURITY.md` and `CONTRIBUTING.md`.

### Fixed

- Open redirect through a crafted share-link token in the password form.
- Share-link passwords could be guessed from many IPs; there is now a per-link limit too.
- Cron secret is compared in constant time.
- Reports: the billable filter's "all" option was labelled "All time"; it now reads "All entries".
- Money always shows cents, so amounts line up in tables.
- Without an email provider, the unclearable "confirm your email" banner is hidden and the reset page explains what to do.

## 0.2.0 (December 2, 2026)

First complete build of HourPath.

### Added

- Brand: HourPath symbol ("the route"), wordmark, app icons, favicon, Open Graph image, design tokens for light and dark, validated data palette.
- Marketing site: route motion system (scroll-drawn line continuing the logo, sticky "now" node), hero load sequence, working timer demo, project lanes, team view, weekly review, client-link builder, trust/comparison, pricing, FAQ, privacy and terms, robots, sitemap, manifest.
- Accounts: sign up, sign in, password reset, email verification, sessions, profile, password change, sign out other devices, account deletion.
- Workspaces, roles (7), invitations, member management, settings, deletion.
- Clients, projects (rates, budgets, deadlines, visibility, members), tasks.
- Timer with pause/resume/switch/continue, server-side state, offline queue with idempotent retries, header mini-timer, keyboard shortcut.
- Manual entries (DST-safe), editing and deletion with permissions and locked weeks.
- Timesheets: day/week/month, mine/team, submit and approve.
- Dashboard with totals, 14-day chart, live team, budgets.
- Reports with filters and grouping, CSV and PDF export.
- Client share links with password, expiry, revocation and access log.
- Optional consent-based screen capture, encrypted at rest, with retention.
- Notifications and activity log.
- Postgres schema with RLS, app role, overlap/duplicate/single-timer constraints; migration runner.
- Tests: 15 unit (PGlite), 3 end-to-end (Playwright).
- Documentation set in `docs/`.

## 0.1.0 (December 2, 2026)

- Repository, Vercel project, first production deploy, preview deploys verified.
