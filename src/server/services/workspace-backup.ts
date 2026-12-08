import "server-only";
import { randomUUID } from "node:crypto";
import type { Tx } from "../db";
import { openBackup, sealBackup } from "../backup";
import { UserError } from "../errors";
import { audit } from "./audit";
import { exportWorkspace } from "./workspace-export";
import type { WsCtx } from "./workspace";

/** The whole workspace as an encrypted .hourpath file (owners and admins). */
export async function backupWorkspace(tx: Tx, ctx: WsCtx) {
  const data = await exportWorkspace(tx, ctx, "backup");
  return sealBackup(data, ctx.workspace.name);
}

type Row = Record<string, unknown>;
type Export = {
  format: string;
  version: number;
  workspace: Row & { id: string; name: string; slug: string };
  members: (Row & { user_id: string; name: string; email: string; role: string; client_id: string | null })[];
  clients: (Row & { id: string })[];
  projects: (Row & { id: string; client_id: string | null })[];
  project_members: { project_id: string; user_id: string }[];
  tasks: (Row & { id: string; project_id: string; assignee_id: string | null })[];
  time_entries: (Row & { id: string; user_id: string; project_id: string | null; task_id: string | null; invoice_id: string | null; ended_at: string | null })[];
  timesheet_approvals: (Row & { user_id: string; reviewed_by: string | null })[];
  client_approvals: (Row & { client_id: string; decided_by: string | null })[];
  slot_comments: (Row & { user_id: string; author_id: string | null; resolved_by: string | null })[];
  invoices: (Row & { id: string; client_id: string })[];
  invoice_lines: (Row & { invoice_id: string; project_id: string | null })[];
};

// Workspace settings that come back with a restore. Identity, owner and dates are new.
const WORKSPACE_COLUMNS = [
  "name", "timezone", "week_start", "currency", "default_rate_cents", "require_timesheet_approval", "screenshots_enabled",
  "screenshot_interval_min", "screenshot_retention_days", "track_activity", "track_apps", "track_window_titles", "allow_slot_delete",
  "client_portal_details", "client_portal_amounts", "invoice_prefix", "invoice_next_number", "invoice_details", "invoice_footer",
  "invoice_tax_bp", "invoice_terms_days", "timer_autostop_hours",
] as const;

/** Bulk insert typed by the table's own row type. Column names come from this file only. */
async function insertRows(tx: Tx, table: string, cols: string[], rows: Row[], suffix = "") {
  if (!rows.length) return [] as { id?: string }[];
  const list = cols.join(", ");
  return tx.q<{ id?: string }>(
    `INSERT INTO ${table} (${list}) SELECT ${list} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb) ${suffix}`,
    [JSON.stringify(rows)],
  );
}

function pick(row: Row, cols: readonly string[]) {
  const out: Row = {};
  for (const c of cols) if (c in row) out[c] = row[c];
  return out;
}

async function freeSlug(tx: Tx, base: string) {
  const clean = base.slice(0, 36).replace(/-+$/, "");
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 ? clean : `${clean}-restored${i > 1 ? `-${i}` : ""}`;
    if (!(await tx.one(`SELECT 1 FROM workspaces WHERE slug = $1`, [slug]))) return slug;
  }
  return `${clean.slice(0, 20)}-${randomUUID().slice(0, 8)}`;
}

/**
 * Opens a backup and rebuilds it as a new workspace owned by the person
 * restoring it. Must run in system context.
 *
 * Only someone who was an owner or admin of the backed-up workspace (same,
 * confirmed email) can restore it. Everyone else comes back with their old
 * role but without access until the new owner restores it. People with no
 * HourPath account keep their name on their time as former members.
 */
export async function restoreWorkspace(tx: Tx, user: { id: string; email: string; emailVerified: boolean }, file: Buffer) {
  if (!user.emailVerified) throw new UserError("Confirm your email first, then restore the backup.");
  const { header, data: raw } = openBackup(file);
  const data = raw as Export;
  if (data?.format !== "hourpath-workspace-export" || data.version !== 1 || !data.workspace) {
    throw new UserError("This backup was made by a version of HourPath that can't be restored here.");
  }
  if (await tx.one(`SELECT 1 FROM workspaces WHERE id = $1`, [data.workspace.id])) {
    throw new UserError("That workspace still exists in HourPath, so there's nothing to restore. Ask its owner to invite you.");
  }
  const me = data.members.find((m) => m.email === user.email);
  if (!me || (me.role !== "owner" && me.role !== "admin")) {
    throw new UserError("Only an owner or admin of that workspace can restore it. Sign in with the email they used.");
  }

  // People: the restorer, existing accounts, and former members without one.
  const userMap = new Map<string, string>();
  const formers: Row[] = [];
  for (const m of data.members) {
    if (m.user_id === me.user_id) {
      userMap.set(m.user_id, user.id);
      continue;
    }
    const existing = await tx.one<{ id: string }>(`SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL`, [m.email]);
    if (existing) {
      userMap.set(m.user_id, existing.id);
    } else {
      const id = randomUUID();
      userMap.set(m.user_id, id);
      formers.push({ id, email: `restored-${id}@restored.invalid`, name: String(m.name || "Former member").slice(0, 120), deleted_at: new Date().toISOString() });
    }
  }
  await insertRows(tx, "users", ["id", "email", "name", "deleted_at"], formers);
  const u = (id: string | null | undefined) => (id ? (userMap.get(id) ?? null) : null);
  const newIds = () => new Map<string, string>();

  // Workspace.
  const slug = await freeSlug(tx, data.workspace.slug);
  const wsRow = { ...pick(data.workspace, WORKSPACE_COLUMNS), id: randomUUID(), slug, owner_id: user.id };
  await insertRows(tx, "workspaces", Object.keys(wsRow), [wsRow]);
  const ws = wsRow.id;

  const clientIds = newIds();
  await insertRows(
    tx,
    "clients",
    ["id", "workspace_id", "name", "contact_name", "contact_email", "notes", "archived_at", "created_at"],
    data.clients.map((c) => {
      const id = randomUUID();
      clientIds.set(c.id, id);
      return { ...c, id, workspace_id: ws };
    }),
  );
  const cl = (id: string | null | undefined) => (id ? (clientIds.get(id) ?? null) : null);

  await insertRows(
    tx,
    "memberships",
    ["workspace_id", "user_id", "role", "rate_cents", "client_id", "status", "created_at"],
    data.members.map((m) => {
      const mine = m.user_id === me.user_id;
      const role = mine ? "owner" : m.role === "owner" ? "admin" : m.role;
      return { ...m, workspace_id: ws, user_id: u(m.user_id), role, client_id: role === "client_viewer" ? cl(m.client_id) : null, status: mine ? "active" : "deactivated" };
    }).filter((m) => m.role !== "client_viewer" || m.client_id),
  );

  const projectIds = newIds();
  await insertRows(
    tx,
    "projects",
    ["id", "workspace_id", "client_id", "name", "description", "color", "billable", "rate_cents", "billing_type", "fixed_price_cents", "budget_minutes", "budget_cents", "deadline", "visibility", "archived_at", "created_at"],
    data.projects.map((p) => {
      const id = randomUUID();
      projectIds.set(p.id, id);
      return { ...p, id, workspace_id: ws, client_id: cl(p.client_id) };
    }),
  );
  const pr = (id: string | null | undefined) => (id ? (projectIds.get(id) ?? null) : null);
  await insertRows(
    tx,
    "project_members",
    ["workspace_id", "project_id", "user_id"],
    data.project_members.filter((x) => pr(x.project_id) && u(x.user_id)).map((x) => ({ workspace_id: ws, project_id: pr(x.project_id), user_id: u(x.user_id) })),
  );

  const taskIds = newIds();
  await insertRows(
    tx,
    "tasks",
    ["id", "workspace_id", "project_id", "name", "assignee_id", "status", "estimate_minutes", "created_at"],
    data.tasks.filter((t) => pr(t.project_id)).map((t) => {
      const id = randomUUID();
      taskIds.set(t.id, id);
      return { ...t, id, workspace_id: ws, project_id: pr(t.project_id), assignee_id: u(t.assignee_id) };
    }),
  );

  const invoiceIds = newIds();
  await insertRows(
    tx,
    "invoices",
    ["id", "workspace_id", "client_id", "number", "status", "issue_date", "due_date", "period_from", "period_to", "currency", "subtotal_cents", "discount_cents", "tax_bp", "tax_cents", "total_cents", "notes", "sent_at", "paid_at", "voided_at", "created_at"],
    data.invoices.filter((i) => cl(i.client_id)).map((i) => {
      const id = randomUUID();
      invoiceIds.set(i.id, id);
      return { ...i, id, workspace_id: ws, client_id: cl(i.client_id) };
    }),
  );
  await insertRows(
    tx,
    "invoice_lines",
    ["workspace_id", "invoice_id", "position", "kind", "project_id", "description", "quantity", "unit_cents", "amount_cents"],
    data.invoice_lines.filter((l) => invoiceIds.has(l.invoice_id)).map((l) => ({ ...l, workspace_id: ws, invoice_id: invoiceIds.get(l.invoice_id), project_id: pr(l.project_id) })),
  );

  // Time. Running timers aren't restored, and time that would overlap what
  // someone already tracked elsewhere is skipped (one person can't be in two places).
  const finished = data.time_entries.filter((e) => e.ended_at && u(e.user_id));
  const inserted = await insertRows(
    tx,
    "time_entries",
    ["workspace_id", "user_id", "project_id", "task_id", "description", "billable", "rate_cents", "started_at", "ended_at", "paused_seconds", "source", "invoice_id", "client_request_id", "created_by", "created_at"],
    finished.map((e) => ({
      ...e,
      workspace_id: ws,
      user_id: u(e.user_id),
      created_by: u(e.user_id),
      project_id: pr(e.project_id),
      task_id: e.task_id ? (taskIds.get(e.task_id) ?? null) : null,
      invoice_id: e.invoice_id ? (invoiceIds.get(e.invoice_id) ?? null) : null,
      client_request_id: randomUUID(),
    })),
    "ON CONFLICT DO NOTHING RETURNING id",
  );

  await insertRows(
    tx,
    "timesheet_approvals",
    ["workspace_id", "user_id", "week_start", "status", "note", "reviewed_by"],
    data.timesheet_approvals.filter((a) => u(a.user_id)).map((a) => ({ ...a, workspace_id: ws, user_id: u(a.user_id), reviewed_by: u(a.reviewed_by) })),
  );
  await insertRows(
    tx,
    "client_approvals",
    ["workspace_id", "client_id", "week_start", "status", "note", "decided_by", "decided_at"],
    data.client_approvals.filter((a) => cl(a.client_id)).map((a) => ({ ...a, workspace_id: ws, client_id: cl(a.client_id), decided_by: u(a.decided_by) })),
  );
  await insertRows(
    tx,
    "slot_comments",
    ["workspace_id", "user_id", "slot_start", "author_id", "kind", "body", "created_at", "resolved_at", "resolved_by", "resolution"],
    data.slot_comments.filter((c) => u(c.user_id)).map((c) => ({ ...c, workspace_id: ws, user_id: u(c.user_id), author_id: u(c.author_id), resolved_by: u(c.resolved_by) })),
  );

  await audit(tx, {
    workspaceId: ws,
    actorId: user.id,
    action: "workspace.restored",
    metadata: { backup: header.id, exportedAt: header.exported_at, entries: inserted.length, skipped: finished.length - inserted.length },
  });
  return {
    slug,
    name: String(data.workspace.name),
    entries: inserted.length,
    skipped: finished.length - inserted.length,
    people: data.members.length - 1,
  };
}
