# Database schema

Postgres (Neon). Migrations: `db/migrations/*.sql`, applied in order and recorded in `hp_migrations`.

## Tables

| Table | Purpose | Key constraints |
|---|---|---|
| `users` | Accounts | `email` unique, lowercase; soft delete |
| `sessions` | Login sessions | `id` = SHA-256 of the token |
| `email_tokens` | Verify / reset links | `token_hash` unique, single use, expiry |
| `workspaces` | Tenants | `slug` unique and format-checked; capture policy columns; `client_portal_details` and `client_portal_amounts` decide what client viewers see |
| `memberships` | User ↔ workspace with role | unique (workspace, user); client viewers must have `client_id` |
| `invitations` | Pending invites | one open invite per (workspace, email); 7-day expiry |
| `clients` | Clients | unique (workspace, id) for composite foreign keys |
| `projects` | Projects | client in same workspace; budgets > 0; visibility |
| `project_members` | Assigned people | composite FK keeps project in workspace |
| `tasks` | Tasks | project in same workspace |
| `time_entries` | Time | see below |
| `timesheet_approvals` | Weekly submit/approve | unique (workspace, user, week_start) |
| `client_approvals` | A client's sign-off on one week: `approved` or `changes_requested` with a note | unique (workspace, client, week_start); cascades with the client |
| `slot_comments` | Comments on someone's 10-minute slot; `kind` is `comment` or `removal_request`; requests record `resolution` (`removed` or `kept`) | indexed by (workspace, user, slot_start) |
| `share_links` | Client links | `token_hash` unique; client or project required; dates ordered; `all_time` covers every day up to today; `token_sealed` is the token encrypted with the server key, for Copy link |
| `share_link_access` | Link access log | outcome: viewed / password_failed / expired / revoked |
| `screenshots` | Encrypted captures | ≤ 600KB; mime whitelist |
| `notifications` | In-app notifications | |
| `audit_events` | Activity log | |
| `rate_limits` | Fixed-window counters | |

Every tenant table carries `workspace_id`. Composite foreign keys `(workspace_id, x_id)` make it impossible for a row to reference another workspace's client, project or task.

## Time entry rules enforced by the database

```sql
-- one running timer per person (across all workspaces)
CREATE UNIQUE INDEX time_entries_one_running ON time_entries (user_id)
  WHERE ended_at IS NULL AND deleted_at IS NULL;

-- no overlapping time for the same person
EXCLUDE USING gist (user_id WITH =,
  tstzrange(started_at, coalesce(ended_at, 'infinity'), '[)') WITH &&)
  WHERE (deleted_at IS NULL);

-- duplicate prevention: the same client request creates one entry
CREATE UNIQUE INDEX time_entries_request_key ON time_entries (user_id, client_request_id);

CHECK (ended_at IS NULL OR ended_at > started_at)
CHECK (ended_at IS NULL OR ended_at - started_at <= interval '24 hours')
CHECK (ended_at IS NULL OR paused_seconds <= duration)
```

## Row Level Security

All tenant tables have RLS **enabled and forced**. Policy:

```sql
USING (hp_bypass() OR workspace_id = ANY (hp_ws()))
```

- `hp_ws()` reads `hp.workspace_ids`, set at the start of each request transaction to the user's active memberships.
- `hp_bypass()` reads `hp.bypass`, set only by system code paths (auth, public links, cron), never from user input.
- `users` is visible only to yourself and people who share a workspace with you.
- `sessions`, `email_tokens`, `rate_limits` are system-only.
- Migration `0002_app_role.sql` creates `hourpath_app` (NOLOGIN, NOBYPASSRLS). Each transaction runs `SET LOCAL ROLE hourpath_app`, so RLS applies even if the connection role could bypass it.

## Indexes

Entries by (workspace, started_at), (user, started_at), (workspace, project); clients/projects by workspace and archive state; audit and notifications by recency.
