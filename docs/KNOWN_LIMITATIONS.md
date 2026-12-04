# Known limitations

Honest list of what isn't done or isn't possible in this release.

## Blocked on outside setup

| Item | Status | What's needed |
|---|---|---|
| Database in production | App pages need `DATABASE_URL` | Add Neon from Vercel → Storage and connect it to `hourpath` |
| Real email delivery | Without an email provider, verification/reset/invite emails can't be sent in production. Invites still show a copyable link | Set SMTP_USER and SMTP_PASS (a Gmail app password, no domain needed, about 500 emails a day), or add Resend with a verified domain |
| Design Intelligence | Not accessed (private repo, access denied to the build session) | Grant access; see `DESIGN_INTELLIGENCE_INTEGRATION.md` |
| Brand clearance | Social handles, GitHub org and trademark databases not checked directly; hourpath.com is taken | Manual checks listed in `BRAND_NAME_CLEARANCE.md` |

## Product gaps

- No billing or payments (early access is free).
- No two-factor authentication, SSO or SCIM.
- No invoicing (reports export to CSV/PDF for your invoicing tool).
- No integrations (calendar, Slack, Jira, accounting) and no public API or webhooks.
- Idle detection is in the Windows app only; there are no reminders to start a timer.
- No ownership transfer UI (owner must delete shared workspaces before deleting their account).
- Timesheet approvals are weekly only.
- Entries count on the day they start; an overnight entry isn't split across days.
- A single entry is capped at 24 hours.
- Notifications are in-app only (no email digests).
- English only; currency is per workspace (no multi-currency rates).
- Planned pricing isn't decided; the site says so.

## Browser capture limits

See `SCREENSHOT_AND_MONITORING_LIMITATIONS.md`: permission each session, not on phones, background tab throttling. Activity levels, app names and captures that keep running in other apps need the Windows app.

## Windows app

- Windows 10 and 11 (64-bit) only so far.
- Not code-signed yet, so SmartScreen warns on first install (More info, then Run anyway). Fix: buy a code-signing certificate and add it to the release workflow.
- Updates aren't automatic: the app checks GitHub Releases on request and links to the new installer.
- Timer actions need a connection (the timer lives on the server). Screenshots and activity are queued offline.

## Engineering

- Rate limiting is per fixed window in Postgres (fine at this scale; move to a dedicated store if traffic grows).
- Cross-browser e2e runs only in Chrome so far; no automated accessibility audit yet.
- PDF export uses standard fonts (Latin characters only; others become "?").
- Large workspaces (10,000+ entries per report) haven't been load tested.
