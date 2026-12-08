import "server-only";
import type { Tx } from "../db";
import { audit } from "./audit";
import { assertCan, type WsCtx } from "./workspace";

/**
 * Everything a workspace owns, as one JSON document: clients, projects,
 * tasks, people, time, approvals, comments and invoices. Leaves out secrets
 * (password hashes, link tokens, device tokens) and screenshot images.
 */
export async function exportWorkspace(tx: Tx, ctx: WsCtx, kind: "json" | "backup" = "json") {
  assertCan(ctx, "workspace.manage");
  const ws = ctx.workspace.id;
  const q = <T>(sql: string) => tx.q<T>(sql, [ws]);
  const data = {
    format: "hourpath-workspace-export",
    version: 1,
    exported_at: new Date().toISOString(),
    workspace: (await tx.one(
      `SELECT id, name, slug, timezone, week_start, currency, default_rate_cents, require_timesheet_approval, screenshots_enabled,
              screenshot_interval_min, screenshot_retention_days, track_activity, track_apps, track_window_titles, allow_slot_delete,
              client_portal_details, client_portal_amounts, invoice_prefix, invoice_next_number, invoice_details, invoice_footer,
              invoice_tax_bp, invoice_terms_days, timer_autostop_hours, created_at
         FROM workspaces WHERE id = $1`,
      [ws],
    ))!,
    members: await q(
      `SELECT u.id AS user_id, u.name, u.email, m.role, m.status, m.client_id, m.rate_cents, m.created_at
         FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 ORDER BY u.name`,
    ),
    clients: await q(`SELECT id, name, contact_name, contact_email, notes, archived_at, created_at FROM clients WHERE workspace_id = $1 ORDER BY name`),
    projects: await q(
      `SELECT id, client_id, name, description, color, billable, rate_cents, billing_type, fixed_price_cents, budget_minutes, budget_cents,
              deadline, visibility, archived_at, created_at
         FROM projects WHERE workspace_id = $1 ORDER BY name`,
    ),
    project_members: await q(`SELECT project_id, user_id FROM project_members WHERE workspace_id = $1`),
    tasks: await q(`SELECT id, project_id, name, assignee_id, status, estimate_minutes, created_at FROM tasks WHERE workspace_id = $1`),
    time_entries: await q(
      `SELECT id, user_id, project_id, task_id, description, billable, rate_cents, started_at, ended_at, paused_seconds, source, invoice_id, created_at
         FROM time_entries WHERE workspace_id = $1 AND deleted_at IS NULL ORDER BY started_at`,
    ),
    timesheet_approvals: await q(`SELECT user_id, to_char(week_start, 'YYYY-MM-DD') AS week_start, status, note, reviewed_by FROM timesheet_approvals WHERE workspace_id = $1`),
    client_approvals: await q(`SELECT client_id, to_char(week_start, 'YYYY-MM-DD') AS week_start, status, note, decided_by, decided_at FROM client_approvals WHERE workspace_id = $1`),
    slot_comments: await q(`SELECT id, user_id, slot_start, author_id, kind, body, created_at, resolved_at, resolved_by, resolution FROM slot_comments WHERE workspace_id = $1`),
    invoices: await q(
      `SELECT id, client_id, number, status, to_char(issue_date, 'YYYY-MM-DD') AS issue_date, to_char(due_date, 'YYYY-MM-DD') AS due_date,
              to_char(period_from, 'YYYY-MM-DD') AS period_from, to_char(period_to, 'YYYY-MM-DD') AS period_to, currency,
              subtotal_cents, discount_cents, tax_bp, tax_cents, total_cents, notes, sent_at, paid_at, voided_at, created_at
         FROM invoices WHERE workspace_id = $1 ORDER BY created_at`,
    ),
    invoice_lines: await q(`SELECT invoice_id, position, kind, project_id, description, quantity, unit_cents, amount_cents FROM invoice_lines WHERE workspace_id = $1`),
    share_links: await q(
      `SELECT id, title, token_hint, client_id, project_id, to_char(date_from, 'YYYY-MM-DD') AS date_from, to_char(date_to, 'YYYY-MM-DD') AS date_to,
              all_time, revoked_at, expires_at, created_at
         FROM share_links WHERE workspace_id = $1`,
    ),
  };
  await audit(tx, { workspaceId: ws, actorId: ctx.userId, action: kind === "backup" ? "export.backup" : "export.workspace", metadata: { entries: data.time_entries.length } });
  return data;
}
