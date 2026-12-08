# Changelog

## 3.0.0 (December 9, 2026)

### Added

- **Encrypted workspace backups.** Owners and admins download the whole workspace (clients, projects, tasks, people and roles, time, approvals, comments, invoices and settings) as a `.hourpath` file from Settings → Backup and your data. It's encrypted with AES-256-GCM using a key only the server holds, so the file is unreadable anywhere else, and any change to it is detected.
- **Restore from a backup.** From Account, or while signing up again ("Start a workspace" → Restore a backup). The person restoring must have been an owner or admin of that workspace, with the same confirmed email. It comes back as a new workspace; teammates return with their old roles, waiting for the owner to restore their access; people who no longer have an account keep their name on their time. A backup can't be restored while its workspace still exists, and nobody's time is ever counted twice.
- A readable JSON copy sits next to the backup for moving data to other tools.

### Security

- Full security audit. Findings and fixes are in docs/SECURITY.md: an open-redirect edge case on sign-in (`/\evil.com`, `/<tab>/evil.com`) is closed, invitation emails now need a confirmed email and are limited to 30 an hour and 100 a day per person, production refuses to hash IPs without `AUTH_SECRET`, and the invite link on the sign-up page is validated.
- Backups and restores are rate limited, size capped and protected against decompression bombs.

### Changed

- The film: the logo and wordmark are now exactly centered on the brand and end screens (they sat about 30 to 60 pixels right of the tagline), the lime path lands precisely on the logo's stem, and the "Copy link" shot stays centered.
- README and homepage describe backups, restores and how people join.

## 2.3.0 (December 4, 2026)

### Added

- **Clear joining for every role.** Onboarding now asks whether you're starting a workspace or joining a team. Joiners see invitations sent to their email with a Join button, or plain steps to get invited. Nobody picks their own role: the person who invites them does.
- Invitations wait inside HourPath too. If someone signed up on their own, an invitation to their confirmed email shows in onboarding, in Account and as a banner in the app.
- **Leave a workspace** from Account. Your time stays with the workspace, and an admin can invite you back with any role.
- **Make owner.** The owner can hand the workspace to another member and stay on as an admin.
- **Resend** an invitation from Team. It sends a fresh link and the old one stops working.
- A "How people join" guide on the Team page, and an Account section listing every workspace with your role in it.
- New emails: role changed, someone joined, someone left, you became the owner, and a task assigned to you. The invitation email now says what the role allows and which address to sign up with. All of them can be previewed in Settings → Email.

### Fixed

- Someone who left or was removed couldn't be invited again.

### Changed

- Only `main` deploys on Vercel. Branch and pull request previews are off, so a release is one deployment and the free plan's daily limit isn't reached again.

## 2.2.0 (December 4, 2026)

### Added

- **Email without a domain.** HourPath can now send through a Gmail account with an app password. Set SMTP_USER and SMTP_PASS in Vercel and every email (verification, password reset, invites, notifications, digests, reminders) goes out from that address to anyone, up to about 500 a day. Other SMTP servers work too through SMTP_HOST and SMTP_PORT. Resend still works and wins when both are set.

### Changed

- Settings → Email shows the Gmail steps, with a link to Google's app passwords page, and its list no longer shows each number twice.

## 2.1.0 (December 3, 2026)

### Added

- **Install HourPath on your phone.** Add it to your home screen and it opens full screen like any other app, with no app store. Works on iPhone, iPad and Android, and on desktop Chrome and Edge.
  - On Android and desktop, an "Install app" button (in your account menu and on the Download page). On iPhone, a one-time card shows the two taps, since Safari has no install button. Dismissed cards stay away for 30 days.
  - Press and hold the icon for shortcuts to your Timer, Timesheet, Timeline and Invoices.
  - A dot on the app icon while your timer runs, where the phone supports it.
  - A branded offline page when the connection drops, which reloads itself when you're back, and a notice in the app while you're offline.
  - Opens faster: versioned app files are kept on the device. Pages and your data are never stored on the device.
  - Proper icons for Android's shaped icons and iPhone's home screen, and a dark status bar.
- The Download page has an "On your phone" section with steps for iPhone and Android.

### Fixed

- The screenshot seed data left too little room for its running timer at some times of day, which failed the layout audit.

## 2.0.0 (December 3, 2026)

### Added

- **Invoices.** Turn tracked time into invoices.
  - "Ready to bill" lists every client with unbilled billable time and fixed prices. Creating an invoice builds a draft with one line per project and person; fixed-price projects are billed once, at their price.
  - Optionally bill only the weeks the client approved in their portal.
  - Edit any line, add your own, and set a discount, tax and notes. Issuing gives it the next number (your prefix, for example INV-0001) and locks it.
  - Mark invoices paid or unpaid, void unpaid ones, delete drafts. A clean PDF for each.
  - Billed time is locked against edits, deletes and slot removal until its draft is deleted or the invoice is voided, so nothing is billed twice or changes after billing.
  - Clients see their issued invoices in their portal, with the PDF, and are notified when one is issued.
  - The Invoices page shows what's awaiting payment, what's overdue, and what was paid this month.
- **Budget alerts.** Owners, admins and managers are told once when a project passes 80% of its budget, and once when it passes 100%.
- **Long-running timers.** People are reminded when a timer passes 10 hours. Workspaces can also stop timers left running after 8, 10, 12, 16 or 24 hours; the entry ends at exactly the limit, and the person is told.
- **Email, ready to switch on.** Every notification has an email template: approvals, comments and removal requests, invoices, timesheets, budgets, timers, a weekly digest for clients (last week's hours, with a link to approve) and a Friday reminder to submit timesheets. Emails go out once the Resend integration is added in Vercel; until then everything shows under the bell. Preview every template in Settings → Email, and turn email copies off in Account settings.
- **Download everything.** Owners and admins can download the whole workspace as one JSON file from Settings. Passwords, link tokens and screenshot images are left out.

### Changed

- Badges keep their own type inside large headings.
- Timesheet-submitted notifications open the team view of the right week.

## 1.9.2 (December 3, 2026)

### Changed

- The sidebar's Collapse control moved to the bottom, where people expect it: a full-width "Collapse" row with its shortcut (Ctrl B, or ⌘ B on Mac), and a single expand arrow when folded.
- On short screens the menu fades out softly where it scrolls under the bottom controls.

### Fixed

- CI installs retry when the npm registry is slow, instead of failing the run (a registry idle timeout turned one main build red).

## 1.9.1 (December 3, 2026)

### Fixed

- The sidebar stays pinned to the full height of the window while you scroll. A CSS rule had turned off its sticky position.

### Added

- Fold the sidebar down to icons with the arrow on its edge, or Ctrl+B (Cmd+B on Mac). Hover an icon to see its name. HourPath remembers your choice.
- The phone menu closes with Escape and stops the page behind it from scrolling.

### Tests

- The client portal tests now place their sample work a few hours before the run instead of at a fixed time yesterday. Before, they failed whenever the run started late enough in the day that yesterday morning's screenshots fell outside the 24-hour upload window.

## 1.9.0 (December 3, 2026)

### Changed

- One brand look for every stat tile. Icons sit on an ink chip with a lime glyph, the way the logo's lime node sits on its route. The rainbow tile colours are gone, and every tile has the same soft lime light in its corner.
- Labels are written in plain sentence case. The tracked-out capitals on section labels and table headings are gone, and lists read as sentences ("Website rebuild, Harbor & Pine") instead of strings joined by dots.
- The dashboard and client portal heroes use the brand's lime dot in place of a generic sparkle icon.

### Added

- Light and dark mode switch on the homepage and every website page, in the top bar.
- Desktop app 1.4.0: the same lime look as the website. A lime light behind the window, a pulsing Connected dot, a running timer that glows and shows a lime clock, a lime 10-minute block, lime gradient buttons with a light sweep, lime focus rings and lime scrollbars. Installed apps update themselves from Settings, Check for updates.

## 1.8.1 (December 3, 2026)

### Changed

- Lime scrollbars across the site and app: a rounded lime gradient thumb on a quiet track. It gets brighter and wider on hover, and is slimmer inside menus, dialogs and scrolling tables. Firefox gets a lime thin scrollbar too.

## 1.8.0 (December 3, 2026)

### Changed

- A new look across the whole app, with more lime. The sidebar is now a night panel in both themes, with a lime pill that slides to the page you open. The top bar is frosted glass with a lime hairline, and the page has a soft lime and teal light behind it.
- The dashboard opens with a green hero: your greeting, the week's hours counting up, how much is billable, and who is tracking right now.
- Stats on the dashboard, reports, timeline, projects and clients are coloured tiles with icons, and the numbers count up.
- Pages ease in when you open them. Headings, lists and tiles rise in one after another, progress bars grow into place, and project cards lift on hover.
- Lime buttons have a soft gradient and a light sweep on hover. The timer glows gently while it runs. Notifications show an unread count.
- Panels, badges, empty states and tables have new depth, colour and hover states.
- Anyone who has "reduce motion" turned on gets the same design without the movement.
- README screenshots refreshed.

## 1.7.0 (December 3, 2026)

### Added

- Client portal. People invited as client viewers now land on a live, green portal for their client: hours this week with a count-up, who's working right now, totals for the month and all time, what's been billed, every project with budget progress, the last 14 days, the latest entries and their past sign-offs.
- Client timesheet. Client viewers get a read-only week of every hour on their projects, by person and day, with amounts and every entry. Each day links to its 10-minute slots.
- Weekly sign-off. Clients can approve a week's hours or ask for changes with a note. Owners, admins and managers are notified, and the client's page shows every decision.
- Slot comments. Anyone who can see a 10-minute slot can comment on it from the Timeline, including clients on their own projects. Clients and managers can ask for a slot to be removed (for example, for inactivity); the person who tracked it or a manager removes the time or keeps it with a reply, and everyone in the thread is notified. Notification links open the slot straight to its comments.
- Timeline for clients: pick anyone who worked on their projects and see their slots, screenshots and activity for that work only.
- Settings, Client portal: choose whether client viewers see amounts, and whether they see screenshots, activity and apps.

### Security

- Client viewers are scoped to their client in every new query. Slots are rebuilt from that client's entries alone, and a screenshot is shown only when it was taken while one of their projects' timers ran. Covered by new unit tests.

### Fixed

- "Timesheet waiting for review" notifications now open the team view of the right week.

## 1.6.2 (December 3, 2026)

### Added

- Structured data on the homepage (schema.org Organization, SoftwareApplication and VideoObject), so search engines can show HourPath as an app and the film as a video result with its poster.

### Changed

- README screenshots refreshed to match the current app (report filters, phone layouts).

## 1.6.1 (December 3, 2026)

### Changed

- The homepage film has one control instead of the browser's full video bar: a small play / pause button in the corner that fades away while the film plays and comes back when you move the mouse. Clicking the picture also plays and pauses, and the button offers a replay at the end.

## 1.6.0 (December 3, 2026)

The HourPath film.

### Added

- A 54-second film right after the homepage hero: a tracked hour goes from the timer to the budget to the client's report, with a voiceover, music and sound design. It plays with sound when pressed (nothing downloads before that), has captions, and sits next to **Try HourPath** and **Get the desktop app**.
- The film's preview at the top of the README, linking to the full film.
- The film's source in `docs/film/` (one HTML page that renders every frame, the voiceover script and the render scripts), so it can be changed and re-rendered.

## 1.5.0 (December 3, 2026)

A polish pass across the app.

### Added

- **Get set up** on the dashboard for owners and admins: add a client, create a project, track your first hour, invite your team, and (optional) get the desktop app. Each step ticks itself off from real data, the next one carries the button, and the list goes away when it's done or when you hide it. Replaces the welcome panel that only showed on the first visit.

### Changed

- Report filters use the same controls as the rest of the app, in an even grid: four across on a laptop, two on a phone, with Apply and Reset together.
- Totals on the dashboard and reports show two to a row on phones instead of one, like the timeline.
- The report's group-by tabs scroll sideways on narrow screens instead of wrapping.
- The timeline shows "Not recorded" in a quieter style instead of a large "No data".
- The timeline's person picker matches the other dropdowns.

## 1.4.0 (December 3, 2026)

Client links you can copy any time, all-time reports, and longer-lived links.

### Added

- **All time** option for client links. The report covers every day with tracked time up to today, and keeps growing as new time is tracked, so one link stays current.
- **Copy link** on every active client link, so you can copy the same address again whenever you need it. Links are stored encrypted (AES-256-GCM, the same vault as screenshots) and only people who manage client links can copy them. Links made before this release can't be shown again.
- Change a link's expiry from **Edit**, including bringing an expired link back or making it never expire.

### Changed

- Long reports show the newest 2,000 entries instead of the oldest.

### Fixed

- In forms with two fields side by side, a field without a hint sat lower than its neighbour (Client next to Project in the client link form, Deadline next to the rate in the project form).

### Database

- Migration `0005_share_links.sql` (additive): `share_links.all_time` and `share_links.token_sealed`.

## 1.3.0 (December 3, 2026)

Tighter share links, an update banner in the desktop app, and every security alert closed.

### Added

- The desktop app checks for a new version by itself (20 seconds after it opens, then every 6 hours) and shows "HourPath X is ready" with **Update now** and **Later**. Update now downloads, installs and reopens it.
- Anyone who keeps trying share links that don't exist is locked out of all share links for 10 minutes, so nobody can scan for them. Links are 256-bit random, so they couldn't be guessed anyway.

### Changed

- Link previews (WhatsApp, Slack, email scanners) and crawlers no longer count as visitors on share links. They still see the report's generic title only.
- `robots.txt` no longer blocks `/r/`. A crawler blocked by robots.txt never sees the page's noindex and can still list the bare URL if someone posts it publicly; allowed to fetch, it obeys "noindex, nofollow, noarchive".

### Security

- Closed all open code scanning alerts: every third-party GitHub Action is pinned to a commit, and the desktop preview mock only accepts its own screen names.

## 1.2.0 (December 3, 2026)

Automatic updates for the desktop app.

### Added

- "Check for updates" in the app's Settings now downloads, installs and reopens HourPath by itself when a newer version is out, with a progress bar. Works on Windows and Mac. The timer keeps running throughout, since it lives on the server.
- Updates are signed. The app only installs a package whose signature matches the key built into it, and falls back to opening the download page if the update server can't be reached.
- Each release now includes signed update packages and a `latest.json` manifest, built by CI when the `TAURI_SIGNING_PRIVATE_KEY` repository secret is set.
- The download page explains that you only install once.

### Note

Versions 1.0 and 1.1 predate automatic updates: install 1.2 once by hand, and every update after that is automatic.

## 1.1.0 (December 3, 2026)

HourPath for Mac, project billing that matches how you actually charge, and richer screenshot details.

### Added

- HourPath for Mac: the same app as Windows, built natively for Apple silicon and Intel (macOS 11 or later). Downloads as a disk image from `/download/mac`. Keys and clicks are counted through the system's own event counters, so no extra permission is needed beyond Screen Recording.
- Projects can be billed by the hour or at a fixed price. A fixed-price project shows its price as the billable amount in reports, share links and the dashboard, once, however many hours were tracked.
- "Also use this rate for time already tracked" when editing an hourly project. Setting the rate to 0 with this ticked clears the amount on past entries.
- Opening a screenshot now shows tracked time, activity, key presses, mouse clicks and moves, and the apps used in that 10-minute block. The same details appear in share links when the link shows apps.
- Share links count unique visitors, with total opens in the tooltip.

### Changed

- Screenshots now follow one rule everywhere: one capture per screen in each clock-aligned interval (4:20 to 4:30, 4:30 to 4:40 and so on), at a random moment inside it. The first one is taken a few seconds after the timer starts.
- New workspaces keep screenshots for 90 days by default (was 30). Existing workspaces keep their setting.
- Footer has a single "Download for Windows & Mac" link to the download page.

### Fixed

- A 10-minute block could end up with no screenshot because the random gap between captures sometimes stepped over it.

## 1.0.0 (December 3, 2026)

HourPath 1.0: the Windows app, and the website ready for it (phases 6 and 7 of the 1.0 plan).

### Added

- HourPath for Windows (`desktop/`), built with Tauri 2: the timer in the tray, sign-in by browser approval or email and password, screenshots of every screen at random times, activity levels (counts only), app names, an idle prompt (keep the time, remove it and keep going, or remove it and stop), an offline queue, start with Windows, and an update check. Its own theme, light and dark.
- `/download`: what the app does, how to install it (including the one-time SmartScreen warning) and exactly what it records.
- Download links in the footer, the closing call to action, Account → Desktop apps and the Timeline.
- `GET /api/v1/me` returns `pausedAt`, so a paused timer shows the right time everywhere.
- GitHub Actions builds, tests, lints, silently installs and launches the app on Windows for every change, and publishes tagged releases.

### Changed

- Homepage, FAQ and privacy policy now describe the Windows app honestly: activity, apps and window titles are optional and off by default, and window titles can include web page titles.
- Screenshots of the same screen must be at least half an interval apart (was the interval less 30 seconds), to fit the app's random timing.

### Fixed

- Pages with animation (homepage, sign-in art, charts) threw React hydration error #418 for anyone with "reduce motion" turned on.

## 0.7.0 (December 2, 2026)

Phase 5 of the 1.0 plan: the server side of the desktop app.

### Added

- Desktop app API (`/api/v1`): sign in, workspaces and their tracking policy, projects and tasks, the timer, activity and app usage per 10-minute slot, and screenshots from every screen. See docs/API_DESIGN.md.
- Two ways to sign the app in: email and password in the app, or approve it in the browser at `/device` with a short code (works without typing a password into the app).
- Account → Desktop apps: see every computer signed in, its version and when it was last active, and sign any of them out.
- Stopping the timer at an earlier moment, so the app can offer to drop idle time.
- Screenshots uploaded late from the app's offline queue are filed at the moment they were taken, if there was tracked time then.

### Changed

- A password reset now signs out every desktop app as well as every browser.

## 0.6.0 (December 2, 2026)

Phase 4 of the 1.0 plan: richer client links, still read-only.

### Added

- Client links can include screenshots, average activity and apps used. Each is off by default, and the link list shows which extras a link includes.
- Screenshots on a link are served through the link itself: every request re-checks that the link is live, unlocked and sharing screenshots, and that the screenshot belongs to the link's own client or project and dates.
- Day, week and month views of the time breakdown, with activity per day when shared.

### Changed

- Node 24 LTS pinned for builds and CI; ESLint stays on 9 until Next.js's lint plugins support 10.
- Visual test seeding works when several runs share one database.

## 0.5.0 (December 2, 2026)

Phases 2 and 3 of the 1.0 plan: profiles, 10-minute slots and the Timeline.

### Added

- Profile photos: add one while setting up a workspace or in Account. Cropped and shrunk to 256 px in the browser, checked by its bytes on the server, and visible only to people who share a workspace with you.
- Timeline: each day in 10-minute slots with tracked time, screenshots, activity % and the top app, plus totals and time per app. Managers can switch between people.
- Delete a 10-minute slot: trims or splits the entries around it, keeps a running timer running, deletes the slot's screenshot, activity and app data, and records it in the activity log. Respects locked weeks.
- Tracking policy in Settings: activity levels, app names, window titles (only with app names), and whether people may delete their own slots. Members are notified of every change, in plain words.
- Screenshots now record their slot and carry a small preview, so galleries load fast.
- Database (additive only): activity_slots, app_usage, device_tokens, device_codes, and new columns on users, workspaces, screenshots and share_links. A backup branch of the production database was taken in Neon first.

### Fixed

- Dialogs now have accessible names (screen readers announce their title and description).

### Changed

- Captures moved into the Timeline; the old Captures address redirects there.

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
