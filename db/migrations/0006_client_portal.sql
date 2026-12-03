-- Client portal: weekly sign-off by the client, comments on 10-minute slots,
-- and what client viewers are allowed to see. Additive only.

-- What a client viewer sees beyond hours. Owners can turn either off.
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS client_portal_details boolean NOT NULL DEFAULT true;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS client_portal_amounts boolean NOT NULL DEFAULT true;

-- A client's decision on one week of work done for them.
CREATE TABLE IF NOT EXISTS client_approvals (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  client_id    uuid NOT NULL,
  week_start   date NOT NULL,
  status       text NOT NULL CHECK (status IN ('approved','changes_requested')),
  note         text CHECK (length(note) <= 1000),
  decided_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, client_id, week_start),
  FOREIGN KEY (workspace_id, client_id) REFERENCES clients (workspace_id, id) ON DELETE CASCADE
);

-- Comments on someone's 10-minute slot. A removal request asks the slot's
-- owner (or a manager) to take that time off; resolving it records the outcome.
CREATE TABLE IF NOT EXISTS slot_comments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot_start   timestamptz NOT NULL,
  author_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  kind         text NOT NULL DEFAULT 'comment' CHECK (kind IN ('comment','removal_request')),
  body         text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at  timestamptz,
  resolved_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  resolution   text CHECK (resolution IN ('removed','kept'))
);
CREATE INDEX IF NOT EXISTS slot_comments_slot_idx ON slot_comments (workspace_id, user_id, slot_start);
CREATE INDEX IF NOT EXISTS slot_comments_open_idx ON slot_comments (workspace_id, created_at DESC) WHERE resolved_at IS NULL;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['client_approvals','slot_comments'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (hp_bypass() OR workspace_id = ANY (hp_ws())) WITH CHECK (hp_bypass() OR workspace_id = ANY (hp_ws()))', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON client_approvals, slot_comments TO hourpath_app;
