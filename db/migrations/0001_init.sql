-- HourPath initial schema
-- Conventions: uuid primary keys, timestamptz in UTC, workspace_id on every
-- tenant-owned row, soft delete only where history matters (time entries).

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email             text NOT NULL,
  name              text NOT NULL,
  password_hash     text,
  email_verified_at timestamptz,
  timezone          text NOT NULL DEFAULT 'UTC',
  theme             text NOT NULL DEFAULT 'system' CHECK (theme IN ('system','light','dark')),
  deleted_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_lower CHECK (email = lower(email))
);
CREATE UNIQUE INDEX users_email_key ON users (email);

CREATE TABLE sessions (
  id           text PRIMARY KEY,               -- sha256(token), never the token itself
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at   timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  ip           text,
  user_agent   text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE email_tokens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('verify_email','reset_password')),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_tokens_user_idx ON email_tokens (user_id, kind);

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------
CREATE TABLE workspaces (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                      text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  slug                      text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  owner_id                  uuid NOT NULL REFERENCES users(id),
  timezone                  text NOT NULL DEFAULT 'UTC',
  week_start                smallint NOT NULL DEFAULT 1 CHECK (week_start BETWEEN 0 AND 6),
  currency                  text NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  default_rate_cents        integer CHECK (default_rate_cents >= 0),
  -- Optional, disclosed, consent-based browser capture. Off by default.
  screenshots_enabled       boolean NOT NULL DEFAULT false,
  screenshot_interval_min   smallint NOT NULL DEFAULT 10 CHECK (screenshot_interval_min BETWEEN 2 AND 60),
  screenshot_retention_days smallint NOT NULL DEFAULT 30 CHECK (screenshot_retention_days BETWEEN 1 AND 365),
  require_timesheet_approval boolean NOT NULL DEFAULT false,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE clients (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id  uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  contact_name  text,
  contact_email text,
  notes         text,
  archived_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);
CREATE INDEX clients_ws_idx ON clients (workspace_id, archived_at);

CREATE TYPE member_role AS ENUM ('owner','admin','manager','lead','member','freelancer','client_viewer');

CREATE TABLE memberships (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role         member_role NOT NULL,
  rate_cents   integer CHECK (rate_cents >= 0),
  -- client_viewer memberships are scoped to exactly one client
  client_id    uuid,
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active','deactivated')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, user_id),
  FOREIGN KEY (workspace_id, client_id) REFERENCES clients (workspace_id, id) ON DELETE CASCADE,
  CHECK ((role = 'client_viewer') = (client_id IS NOT NULL))
);
CREATE INDEX memberships_user_idx ON memberships (user_id);

CREATE TABLE invitations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  email        text NOT NULL CHECK (email = lower(email)),
  role         member_role NOT NULL CHECK (role <> 'owner'),
  client_id    uuid,
  token_hash   text NOT NULL UNIQUE,
  invited_by   uuid NOT NULL REFERENCES users(id),
  expires_at   timestamptz NOT NULL,
  accepted_at  timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, client_id) REFERENCES clients (workspace_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX invitations_open_key ON invitations (workspace_id, email)
  WHERE accepted_at IS NULL AND revoked_at IS NULL;

-- ---------------------------------------------------------------------------
-- Work structure
-- ---------------------------------------------------------------------------
CREATE TABLE projects (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id   uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  client_id      uuid,
  name           text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  description    text,
  color          text NOT NULL DEFAULT 'signal',
  billable       boolean NOT NULL DEFAULT true,
  rate_cents     integer CHECK (rate_cents >= 0),
  budget_minutes integer CHECK (budget_minutes > 0),
  budget_cents   integer CHECK (budget_cents > 0),
  deadline       date,
  -- visibility: 'workspace' = everyone who tracks time, 'members' = assigned only
  visibility     text NOT NULL DEFAULT 'workspace' CHECK (visibility IN ('workspace','members')),
  archived_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  FOREIGN KEY (workspace_id, client_id) REFERENCES clients (workspace_id, id) ON DELETE SET NULL (client_id)
);
CREATE INDEX projects_ws_idx ON projects (workspace_id, archived_at);
CREATE INDEX projects_client_idx ON projects (workspace_id, client_id);

CREATE TABLE project_members (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id   uuid NOT NULL,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES projects (workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE tasks (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id     uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id       uuid NOT NULL,
  name             text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  assignee_id      uuid REFERENCES users(id) ON DELETE SET NULL,
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  estimate_minutes integer CHECK (estimate_minutes > 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  FOREIGN KEY (workspace_id, project_id) REFERENCES projects (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX tasks_project_idx ON tasks (workspace_id, project_id);

-- ---------------------------------------------------------------------------
-- Time
-- ---------------------------------------------------------------------------
CREATE TABLE time_entries (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id      uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id        uuid,
  task_id           uuid,
  description       text NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  billable          boolean NOT NULL DEFAULT true,
  rate_cents        integer CHECK (rate_cents >= 0),  -- snapshot at creation
  started_at        timestamptz NOT NULL,
  ended_at          timestamptz,                      -- NULL = timer running
  pause_started_at  timestamptz,                      -- NOT NULL = timer paused
  paused_seconds    integer NOT NULL DEFAULT 0 CHECK (paused_seconds >= 0),
  source            text NOT NULL DEFAULT 'timer' CHECK (source IN ('timer','manual')),
  client_request_id uuid NOT NULL,                    -- idempotency key from the client
  created_by        uuid NOT NULL REFERENCES users(id),
  deleted_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, project_id) REFERENCES projects (workspace_id, id) ON DELETE SET NULL (project_id),
  FOREIGN KEY (workspace_id, task_id) REFERENCES tasks (workspace_id, id) ON DELETE SET NULL (task_id),
  CHECK (ended_at IS NULL OR ended_at > started_at),
  CHECK (ended_at IS NULL OR pause_started_at IS NULL),
  CHECK (ended_at IS NULL OR paused_seconds <= extract(epoch FROM (ended_at - started_at))),
  CHECK (ended_at IS NULL OR ended_at - started_at <= interval '24 hours')
);
-- Duplicate prevention: the same client request can only create one entry.
CREATE UNIQUE INDEX time_entries_request_key ON time_entries (user_id, client_request_id);
-- At most one running timer per person, across all workspaces.
CREATE UNIQUE INDEX time_entries_one_running ON time_entries (user_id)
  WHERE ended_at IS NULL AND deleted_at IS NULL;
-- No overlapping time for the same person (running timers extend to infinity).
ALTER TABLE time_entries ADD CONSTRAINT time_entries_no_overlap
  EXCLUDE USING gist (
    user_id WITH =,
    tstzrange(started_at, coalesce(ended_at, 'infinity'::timestamptz), '[)') WITH &&
  ) WHERE (deleted_at IS NULL);
CREATE INDEX time_entries_ws_started_idx ON time_entries (workspace_id, started_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX time_entries_user_started_idx ON time_entries (user_id, started_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX time_entries_project_idx ON time_entries (workspace_id, project_id) WHERE deleted_at IS NULL;

CREATE TABLE timesheet_approvals (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start   date NOT NULL,
  status       text NOT NULL CHECK (status IN ('submitted','approved','rejected')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by  uuid REFERENCES users(id),
  reviewed_at  timestamptz,
  note         text,
  UNIQUE (workspace_id, user_id, week_start)
);

-- ---------------------------------------------------------------------------
-- Sharing, monitoring, audit
-- ---------------------------------------------------------------------------
CREATE TABLE share_links (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id      uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title             text NOT NULL,
  token_hash        text NOT NULL UNIQUE,
  token_hint        text NOT NULL,              -- last 4 chars, for recognising links in the UI
  client_id         uuid,
  project_id        uuid,
  date_from         date NOT NULL,
  date_to           date NOT NULL,
  show_members      boolean NOT NULL DEFAULT true,
  show_descriptions boolean NOT NULL DEFAULT true,
  show_amounts      boolean NOT NULL DEFAULT false,
  password_hash     text,
  expires_at        timestamptz,
  revoked_at        timestamptz,
  created_by        uuid NOT NULL REFERENCES users(id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (date_to >= date_from),
  CHECK (client_id IS NOT NULL OR project_id IS NOT NULL),
  FOREIGN KEY (workspace_id, client_id) REFERENCES clients (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, project_id) REFERENCES projects (workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE share_link_access (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id  uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  share_link_id uuid NOT NULL REFERENCES share_links(id) ON DELETE CASCADE,
  ip_hash       text,
  user_agent    text,
  outcome       text NOT NULL CHECK (outcome IN ('viewed','password_failed','expired','revoked')),
  accessed_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX share_link_access_idx ON share_link_access (share_link_id, accessed_at DESC);

CREATE TABLE screenshots (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id  uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  time_entry_id uuid REFERENCES time_entries(id) ON DELETE SET NULL,
  captured_at   timestamptz NOT NULL DEFAULT now(),
  mime          text NOT NULL CHECK (mime IN ('image/jpeg','image/webp')),
  width         integer NOT NULL,
  height        integer NOT NULL,
  bytes         integer NOT NULL CHECK (bytes <= 600000),
  data          bytea NOT NULL
);
CREATE INDEX screenshots_ws_user_idx ON screenshots (workspace_id, user_id, captured_at DESC);

CREATE TABLE notifications (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         text NOT NULL,
  title        text NOT NULL,
  href         text,
  read_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE TABLE audit_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  action       text NOT NULL,
  target_type  text,
  target_id    text,
  metadata     jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_hash      text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_ws_idx ON audit_events (workspace_id, created_at DESC);

CREATE TABLE rate_limits (
  key          text PRIMARY KEY,
  hits         integer NOT NULL,
  window_start timestamptz NOT NULL
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- Every request runs inside a transaction that sets:
--   hp.user_id        the signed-in user (or '')
--   hp.workspace_ids  comma-separated workspaces the user belongs to
--   hp.bypass         'on' only for system operations (auth, public share links,
--                     retention jobs). Never derived from user input.
-- FORCE makes the policies apply to the table owner as well.
-- ---------------------------------------------------------------------------
CREATE FUNCTION hp_bypass() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('hp.bypass', true), '') = 'on' $$;

CREATE FUNCTION hp_uid() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('hp.user_id', true), '')::uuid $$;

CREATE FUNCTION hp_ws() RETURNS uuid[] LANGUAGE sql STABLE AS
$$ SELECT coalesce(string_to_array(nullif(current_setting('hp.workspace_ids', true), ''), ',')::uuid[], '{}'::uuid[]) $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'clients','memberships','invitations','projects','project_members','tasks',
    'time_entries','timesheet_approvals','share_links','share_link_access',
    'screenshots','notifications','audit_events'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (hp_bypass() OR workspace_id = ANY (hp_ws())) WITH CHECK (hp_bypass() OR workspace_id = ANY (hp_ws()))',
      t
    );
  END LOOP;
END $$;

ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON workspaces
  USING (hp_bypass() OR id = ANY (hp_ws()))
  WITH CHECK (hp_bypass() OR id = ANY (hp_ws()));

-- Users: you can see yourself and people who share a workspace with you.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
CREATE POLICY users_visibility ON users
  USING (
    hp_bypass() OR id = hp_uid()
    OR id IN (SELECT m.user_id FROM memberships m WHERE m.workspace_id = ANY (hp_ws()))
  )
  WITH CHECK (hp_bypass() OR id = hp_uid());

-- Auth tables are only ever touched by system code paths.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sessions','email_tokens','rate_limits'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY system_only ON %I USING (hp_bypass()) WITH CHECK (hp_bypass())', t);
  END LOOP;
END $$;
