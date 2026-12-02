# Changelog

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
