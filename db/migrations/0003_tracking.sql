-- HourPath 1.0: 10-minute slots, activity, app usage, avatars, desktop
-- devices and richer client links.
--
-- Additive only: new tables and new nullable / defaulted columns. Nothing is
-- renamed, dropped or rewritten, so existing data is untouched.

-- Profile photos. Stored small (256 px, about 15 KB), visible to people who
-- share a workspace with the user (the existing users RLS policy).
ALTER TABLE users ADD COLUMN avatar bytea;
ALTER TABLE users ADD COLUMN avatar_mime text CHECK (avatar_mime IN ('image/webp','image/jpeg','image/png'));
ALTER TABLE users ADD COLUMN avatar_updated_at timestamptz;
ALTER TABLE users ADD CONSTRAINT users_avatar_size CHECK (avatar IS NULL OR octet_length(avatar) <= 200000);

-- Workspace tracking policy. All off by default except deleting your own
-- slots; the desktop app does nothing a workspace hasn't switched on.
ALTER TABLE workspaces ADD COLUMN track_activity boolean NOT NULL DEFAULT false;
ALTER TABLE workspaces ADD COLUMN track_apps boolean NOT NULL DEFAULT false;
ALTER TABLE workspaces ADD COLUMN track_window_titles boolean NOT NULL DEFAULT false;
ALTER TABLE workspaces ADD COLUMN allow_slot_delete boolean NOT NULL DEFAULT true;

-- One row per person per 10-minute slot that had tracked time and data
-- from a tracker (desktop app or browser). Counts only: never which keys.
CREATE TABLE activity_slots (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id    uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot_start      timestamptz NOT NULL,
  source          text NOT NULL CHECK (source IN ('desktop','web')),
  active_seconds  integer NOT NULL DEFAULT 0 CHECK (active_seconds BETWEEN 0 AND 600),
  keyboard_events integer NOT NULL DEFAULT 0 CHECK (keyboard_events BETWEEN 0 AND 100000),
  mouse_events    integer NOT NULL DEFAULT 0 CHECK (mouse_events BETWEEN 0 AND 100000),
  activity_pct    smallint CHECK (activity_pct BETWEEN 0 AND 100),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (extract(epoch FROM slot_start)::bigint % 600 = 0),
  UNIQUE (workspace_id, user_id, slot_start)
);
CREATE INDEX activity_slots_ws_user_idx ON activity_slots (workspace_id, user_id, slot_start DESC);

-- Seconds per app within a slot. Window titles only when the workspace allows.
CREATE TABLE app_usage (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot_start   timestamptz NOT NULL,
  app_name     text NOT NULL CHECK (char_length(app_name) BETWEEN 1 AND 120),
  window_title text CHECK (char_length(window_title) <= 300),
  seconds      integer NOT NULL CHECK (seconds BETWEEN 1 AND 600),
  CHECK (extract(epoch FROM slot_start)::bigint % 600 = 0)
);
CREATE INDEX app_usage_ws_user_idx ON app_usage (workspace_id, user_id, slot_start DESC);

-- Screenshots learn which slot and which screen they belong to, and carry a
-- small preview for fast galleries. Existing rows keep NULLs.
ALTER TABLE screenshots ADD COLUMN slot_start timestamptz;
ALTER TABLE screenshots ADD COLUMN screen_index smallint NOT NULL DEFAULT 0;
ALTER TABLE screenshots ADD COLUMN source text NOT NULL DEFAULT 'web' CHECK (source IN ('desktop','web'));
ALTER TABLE screenshots ADD COLUMN thumb bytea;
CREATE INDEX screenshots_slot_idx ON screenshots (workspace_id, user_id, slot_start);

-- Desktop app sign-ins. Only a SHA-256 of the token is stored. Looked up by
-- the server in system context, so the table is system-only under RLS.
CREATE TABLE device_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  platform     text NOT NULL CHECK (platform IN ('windows','macos','linux')),
  app_version  text,
  token_hash   text NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz,
  revoked_at   timestamptz
);
CREATE INDEX device_tokens_user_idx ON device_tokens (user_id);

-- Approving a desktop sign-in from the browser ("device code" flow).
CREATE TABLE device_codes (
  code_hash   text PRIMARY KEY,
  user_code   text NOT NULL UNIQUE,
  device_name text NOT NULL,
  platform    text NOT NULL CHECK (platform IN ('windows','macos','linux')),
  user_id     uuid REFERENCES users(id) ON DELETE CASCADE,
  approved_at timestamptz,
  consumed_at timestamptz,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Client links can include more, each off by default.
ALTER TABLE share_links ADD COLUMN show_screenshots boolean NOT NULL DEFAULT false;
ALTER TABLE share_links ADD COLUMN show_activity boolean NOT NULL DEFAULT false;
ALTER TABLE share_links ADD COLUMN show_apps boolean NOT NULL DEFAULT false;

-- Row Level Security, matching 0001.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['activity_slots','app_usage'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (hp_bypass() OR workspace_id = ANY (hp_ws())) WITH CHECK (hp_bypass() OR workspace_id = ANY (hp_ws()))',
      t
    );
  END LOOP;
  FOREACH t IN ARRAY ARRAY['device_tokens','device_codes'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY system_only ON %I USING (hp_bypass()) WITH CHECK (hp_bypass())', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON activity_slots, app_usage, device_tokens, device_codes TO hourpath_app;
