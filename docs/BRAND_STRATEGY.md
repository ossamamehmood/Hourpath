# Brand strategy

## Positioning

**For** agencies, studios and remote teams who bill by the hour,
**HourPath** is the time tracker that shows where every hour went, from the timer to the client report,
**unlike** monitoring-first trackers that sell surveillance, or spreadsheets that lose the thread.

## Tagline

**Every hour has a path.**

Chosen over the brief's alternatives because it carries the name and the visual system in one line ("path" = the route line, the timeline, the project lane). Alternatives kept for campaigns:

- See the path every hour takes.
- Track it once. See it everywhere.
- Visibility, not surveillance. (trust messaging)

## Audience

| Who | What they need | What HourPath says |
|---|---|---|
| Agency owner | Accurate billing, budget control, margin | Budgets that warn early, approved weeks you can invoice from |
| Project manager | Who's on what, is the project on track | Live team view, project progress, reports by client |
| Designer / developer | Tracking that stays out of the way | One-click timer that can't be lost, no spyware |
| Freelancer | Clean records to share with clients | Client links instead of spreadsheets |
| Client | Proof of work without access to internals | Read-only, scoped, password-protected report |

## Personality

Precise, calm, candid, crafted. Never hype, never surveillance-flavoured, never cute.

| We are | We are not |
|---|---|
| Specific ("2h 10m on Brand system") | Vague ("boost productivity") |
| Candid about limits (what a browser can't do) | Overpromising |
| Calm (paper, ink, one live colour) | Loud gradients and glow |
| Respectful of the people being tracked | A monitoring tool |

## Voice

Plain verbs, sentence case, short sentences. Name things the way users do: "client link", not "share token"; "timesheet", not "time aggregation". Errors say what happened and what to do, without apologising.

## Proof points (all true in the build)

- Timer survives refresh, crash and network loss (server-side state, idempotent actions).
- One running timer, no overlapping entries (database-enforced).
- Workspace isolation in the database (row-level security), roles checked on the server.
- Client links: unguessable, optional password, expiry, revocation, access log, never indexed.
- Screen capture: off by default, consent-based, visible, encrypted, deletable.

No customer logos, testimonials or usage statistics are used anywhere, because none exist yet.
