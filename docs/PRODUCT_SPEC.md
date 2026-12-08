# Product specification

HourPath is one web product at `https://hourpath.vercel.app`: the marketing site at `/` and the application under `/app`. No desktop app, extension, mobile app or monitoring agent.

## Roles

| Role | Summary |
|---|---|
| Owner | Everything, including deleting the workspace |
| Admin | People, settings, everything except deleting the workspace |
| Project manager | Clients, projects, budgets, rates, all time, approvals, client links |
| Team lead | Sees team time, manages tasks, approves timesheets |
| Employee | Tracks own time on workspace projects |
| Freelancer | Tracks time only on assigned projects; never sees rates |
| Client viewer | Client portal for one client: hours, slots and bills, weekly sign-off and slot comments. Can't track or edit time |

The full matrix is in `src/lib/roles.ts` and shown in the app on the Team page.

### How people get a role (2.3)

Roles belong to a membership, not to an account. One person can be an owner in their own workspace, a freelancer in an agency's and a client viewer in a third. Nobody picks their own role at sign-up.

| Situation | What happens |
|---|---|
| Someone runs the work (agency, studio, freelancer, or a client hiring freelancers) | Signs up, picks **Start a workspace**, becomes its owner, then invites people from Team |
| Someone is invited | Gets an email that names the role and what it allows. They sign up or sign in with that exact address and join |
| Someone signed up on their own first | Picks **Join a team** during onboarding. Once their email is confirmed, invitations to it show there with a Join button, and later in Account and as a banner in the app |
| Wrong role | An owner or admin changes it from the member menu on Team. The person is notified |
| Someone wants out | Leaves from Account. Their time stays with the workspace; they can be invited back |
| The owner wants to hand over | **Make owner** on Team (owner only). They become an admin; client viewers can't own a workspace |
| An invite got lost | **Resend** on Team sends a fresh link and voids the old one |

## Backups (3.0)

Settings → Backup and your data: an encrypted `.hourpath` file (owners and admins) and a readable JSON copy. Restore from Account or onboarding. Rules: confirmed email that was an owner or admin in the backup; not while the workspace still exists; new IDs; teammates return deactivated with their roles; people without an account become former members; overlapping time is skipped. Not included: screenshot images, activity samples, share links, tokens.

## Features (implemented)

**Accounts**: sign up, sign in, sign out, password reset (1h single-use link), email verification (24h), change password, sign out other devices, delete account. Sessions: 30 days, sliding, HttpOnly `__Host-` cookie.

**Workspaces**: create (name, URL, time zone, currency, week start), switch between several, settings, delete with typed confirmation.

**Team**: invite by email with a role (7-day link), withdraw invitations, change roles and personal rates, remove and restore access (stops any running timer). Client viewers are tied to one client.

**Clients**: create, edit, archive and restore; contact and internal notes; tracked and billable totals; their projects.

**Projects**: client, colour, description, billable default, hourly rate, budget in hours or money, deadline, visibility (everyone or assigned people), assigned people, archive and restore. Tasks with assignee and estimate.

**Time tracking**: start, pause, resume, stop; project, task, description, billable; switch timers; continue a past entry; manual entries with local times (handles midnight and DST); edit and delete within permissions; a mini timer in the header everywhere; keyboard shortcut Ctrl/Cmd + `.`.

**Timesheets**: day, week and month views; mine or team; per-project or per-person grids with day totals; submit week; approve, send back with a note, reopen. Submitted and approved weeks are locked for members.

**Dashboard**: today, week, month and all-time totals, billable share, 14-day stacked chart, who's tracking now, team hours this week, project budget progress and deadlines, recent entries.

**Reports**: presets and custom range; filter by client, project, person, billable; group by project, client, person, task, day or week; totals and billable amount; CSV (formula-injection safe) and PDF exports.

**Client links**: title, client and/or project, date range, show names / descriptions / amounts, optional password, expiry (7/30/90 days or never), revoke, view counts and last view, access log. Public page is read-only, `noindex`, printable.

**Screen capture** (optional): see `SCREENSHOT_AND_MONITORING_LIMITATIONS.md`.

**Notifications**: invite accepted, timesheet submitted/approved/sent back, task assigned, capture policy changed.

**Activity log**: sensitive actions per workspace, for owners and admins.

## Calculations

- Duration = (end − start) − paused seconds (live for running timers).
- An entry counts on the day it **starts**, in the workspace time zone.
- Billable amount = billable hours × rate snapshot on the entry. Rate priority: project rate → person's rate → workspace default.
- Budget used = tracked hours ÷ budget hours, or billable amount ÷ budget amount.
- Timers longer than 24 hours are capped at 24 hours when stopped, with a notice.

## Invoices (2.0)

Managers (owner, admin, project manager) create invoices from billable time that isn't billed yet: one line per project and person, plus fixed-price projects once. Drafts are fully editable (lines, discount, tax, notes, dates). Issuing assigns the next number and locks the invoice; paid, unpaid and void follow. Billed time can't change until the draft is deleted or the invoice voided. Clients see issued invoices and the PDF in their portal.

## Alerts and email (2.0)

Budget alerts at 80% and 100%; reminders at 10 hours of a running timer; optional automatic stop after 8 to 24 hours. Every notification can be emailed (Resend), with a weekly client digest and a Friday timesheet reminder.
