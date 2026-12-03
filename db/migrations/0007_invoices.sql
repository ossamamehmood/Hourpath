-- Invoices from tracked time, budget alerts and long-timer nudges. Additive only.

-- What invoices say about the workspace, and how they're numbered.
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS invoice_prefix text NOT NULL DEFAULT 'INV-' CHECK (length(invoice_prefix) <= 12);
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS invoice_next_number integer NOT NULL DEFAULT 1 CHECK (invoice_next_number BETWEEN 1 AND 99999999);
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS invoice_details text CHECK (length(invoice_details) <= 1000);
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS invoice_footer text CHECK (length(invoice_footer) <= 1000);
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS invoice_tax_bp integer NOT NULL DEFAULT 0 CHECK (invoice_tax_bp BETWEEN 0 AND 10000);
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS invoice_terms_days integer NOT NULL DEFAULT 14 CHECK (invoice_terms_days BETWEEN 0 AND 365);
-- Stop timers left running this many hours (NULL = never; people are still nudged at 10 hours).
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS timer_autostop_hours integer CHECK (timer_autostop_hours BETWEEN 4 AND 24);

CREATE TABLE IF NOT EXISTS invoices (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id   uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  client_id      uuid NOT NULL,
  -- Drafts have no number; one is given when the invoice is issued.
  number         text,
  status         text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','paid','void')),
  issue_date     date NOT NULL,
  due_date       date NOT NULL,
  period_from    date,
  period_to      date,
  currency       text NOT NULL,
  subtotal_cents bigint NOT NULL DEFAULT 0,
  discount_cents bigint NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  tax_bp         integer NOT NULL DEFAULT 0 CHECK (tax_bp BETWEEN 0 AND 10000),
  tax_cents      bigint NOT NULL DEFAULT 0,
  total_cents    bigint NOT NULL DEFAULT 0,
  notes          text CHECK (length(notes) <= 2000),
  created_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  sent_at        timestamptz,
  paid_at        timestamptz,
  voided_at      timestamptz,
  UNIQUE (workspace_id, id),
  FOREIGN KEY (workspace_id, client_id) REFERENCES clients (workspace_id, id) ON DELETE NO ACTION
);
CREATE UNIQUE INDEX IF NOT EXISTS invoices_number_key ON invoices (workspace_id, number) WHERE number IS NOT NULL;
CREATE INDEX IF NOT EXISTS invoices_ws_idx ON invoices (workspace_id, status, issue_date DESC);
CREATE INDEX IF NOT EXISTS invoices_client_idx ON invoices (workspace_id, client_id);

CREATE TABLE IF NOT EXISTS invoice_lines (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  invoice_id   uuid NOT NULL,
  position     integer NOT NULL DEFAULT 0,
  kind         text NOT NULL DEFAULT 'custom' CHECK (kind IN ('hours','fixed','custom')),
  project_id   uuid,
  description  text NOT NULL CHECK (length(description) BETWEEN 1 AND 500),
  quantity     numeric(12,2) NOT NULL DEFAULT 1,
  unit_cents   bigint NOT NULL DEFAULT 0,
  amount_cents bigint NOT NULL DEFAULT 0,
  FOREIGN KEY (workspace_id, invoice_id) REFERENCES invoices (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS invoice_lines_invoice_idx ON invoice_lines (invoice_id, position);

-- Billed time remembers its invoice, so it is never billed twice.
ALTER TABLE time_entries ADD COLUMN IF NOT EXISTS invoice_id uuid REFERENCES invoices(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS time_entries_invoice_idx ON time_entries (invoice_id) WHERE invoice_id IS NOT NULL;

-- Budget alerts already sent, so each threshold is announced once per project.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS budget_alerted_pct integer NOT NULL DEFAULT 0;
-- Long-running timer nudges already sent for an entry.
ALTER TABLE time_entries ADD COLUMN IF NOT EXISTS long_nudged_at timestamptz;

-- Email copies of notifications: sent after the request, once, when email is set up.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS emailed_at timestamptz;
CREATE INDEX IF NOT EXISTS notifications_unsent_idx ON notifications (created_at) WHERE emailed_at IS NULL;
-- People can turn email copies off in Account settings.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_notifications boolean NOT NULL DEFAULT true;
-- Weekly digests and reminders, sent once per period.
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS digest_sent_for date;
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS reminder_sent_for date;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['invoices','invoice_lines'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (hp_bypass() OR workspace_id = ANY (hp_ws())) WITH CHECK (hp_bypass() OR workspace_id = ANY (hp_ws()))', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON invoices, invoice_lines TO hourpath_app;
