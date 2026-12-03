import "server-only";
import type { Tx } from "../db";
import { ForbiddenError, NotFoundError, UserError } from "../errors";
import { can } from "@/lib/roles";
import { addDays, todayIn } from "@/lib/format";
import { audit } from "./audit";
import { notify } from "./notifications";
import { DURATION_SQL, ENTRY_AMOUNT_SQL, assertCan, type WsCtx } from "./workspace";

/**
 * Invoices are built from billable time that hasn't been billed yet. Hourly
 * projects become one line per project and rate; fixed-price projects become
 * one line at their price, once. Billed entries remember their invoice, so
 * they're never billed twice; deleting a draft or voiding an invoice frees
 * them again.
 *
 * Drafts have no number. Issuing one gives it the workspace's next number,
 * tells the client's viewers, and locks it from editing.
 */

export type InvoiceStatus = "draft" | "sent" | "paid" | "void";

export type InvoiceRow = {
  id: string;
  number: string | null;
  status: InvoiceStatus;
  client_id: string;
  client_name: string;
  issue_date: string;
  due_date: string;
  period_from: string | null;
  period_to: string | null;
  currency: string;
  subtotal_cents: number;
  discount_cents: number;
  tax_bp: number;
  tax_cents: number;
  total_cents: number;
  notes: string | null;
  sent_at: Date | null;
  paid_at: Date | null;
  created_at: Date;
};

export type InvoiceLine = {
  id: string;
  position: number;
  kind: "hours" | "fixed" | "custom";
  project_id: string | null;
  description: string;
  quantity: number;
  unit_cents: number;
  amount_cents: number;
};

const SELECT = `SELECT i.id, i.number, i.status, i.client_id, c.name AS client_name,
       to_char(i.issue_date, 'YYYY-MM-DD') AS issue_date, to_char(i.due_date, 'YYYY-MM-DD') AS due_date,
       to_char(i.period_from, 'YYYY-MM-DD') AS period_from, to_char(i.period_to, 'YYYY-MM-DD') AS period_to,
       i.currency, i.subtotal_cents::float8 AS subtotal_cents, i.discount_cents::float8 AS discount_cents, i.tax_bp,
       i.tax_cents::float8 AS tax_cents, i.total_cents::float8 AS total_cents, i.notes, i.sent_at, i.paid_at, i.created_at
  FROM invoices i JOIN clients c ON c.id = i.client_id`;

/** Client viewers see their own client's issued invoices, when the workspace shares amounts. */
function clientScope(ctx: WsCtx): string | null {
  if (can(ctx.role, "invoices.manage")) return null;
  if (ctx.role === "client_viewer" && ctx.clientId && ctx.workspace.client_portal_amounts) return ctx.clientId;
  throw new ForbiddenError();
}

export function canSeeInvoices(ctx: WsCtx) {
  return can(ctx.role, "invoices.manage") || (ctx.role === "client_viewer" && Boolean(ctx.clientId) && ctx.workspace.client_portal_amounts);
}

export async function listInvoices(tx: Tx, ctx: WsCtx, opts: { clientId?: string } = {}) {
  const client = clientScope(ctx);
  return tx.q<InvoiceRow>(
    `${SELECT}
      WHERE i.workspace_id = $1
        AND ($2::uuid IS NULL OR (i.client_id = $2 AND i.status IN ('sent','paid')))
        AND ($3::uuid IS NULL OR i.client_id = $3)
      ORDER BY (i.status = 'draft') DESC, i.issue_date DESC, i.created_at DESC
      LIMIT 500`,
    [ctx.workspace.id, client, opts.clientId ?? null],
  );
}

export async function getInvoice(tx: Tx, ctx: WsCtx, id: string) {
  const client = clientScope(ctx);
  const inv = await tx.one<InvoiceRow & { client_contact: string | null; client_email: string | null }>(
    `${SELECT.replace("c.name AS client_name", "c.name AS client_name, c.contact_name AS client_contact, c.contact_email AS client_email")}
      WHERE i.id = $1 AND i.workspace_id = $2 AND ($3::uuid IS NULL OR (i.client_id = $3 AND i.status IN ('sent','paid')))`,
    [id, ctx.workspace.id, client],
  );
  if (!inv) throw new NotFoundError("Invoice");
  const lines = await tx.q<InvoiceLine>(
    `SELECT id, position, kind, project_id, description, quantity::float8 AS quantity, unit_cents::float8 AS unit_cents, amount_cents::float8 AS amount_cents
       FROM invoice_lines WHERE invoice_id = $1 ORDER BY position, id`,
    [id],
  );
  const entries = await tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM time_entries WHERE invoice_id = $1`, [id]);
  return { invoice: inv, lines, entryCount: entries?.n ?? 0 };
}

/** Totals for the list page: what's owed, what's late, what came in this month. */
export async function invoiceStats(tx: Tx, ctx: WsCtx) {
  const client = clientScope(ctx);
  const today = todayIn(ctx.workspace.timezone);
  const r = await tx.one<{ outstanding: number; overdue: number; overdue_n: number; paid_month: number; drafts: number }>(
    `SELECT coalesce(sum(total_cents) FILTER (WHERE status = 'sent'), 0)::float8 AS outstanding,
            coalesce(sum(total_cents) FILTER (WHERE status = 'sent' AND due_date < $3::date), 0)::float8 AS overdue,
            count(*) FILTER (WHERE status = 'sent' AND due_date < $3::date)::int AS overdue_n,
            coalesce(sum(total_cents) FILTER (WHERE status = 'paid' AND paid_at >= date_trunc('month', $3::date)), 0)::float8 AS paid_month,
            count(*) FILTER (WHERE status = 'draft')::int AS drafts
       FROM invoices WHERE workspace_id = $1 AND ($2::uuid IS NULL OR (client_id = $2 AND status IN ('sent','paid')))`,
    [ctx.workspace.id, client, today],
  );
  return r!;
}

const DAY = `(e.started_at AT TIME ZONE w.timezone)::date`;
const WEEK_OF = `(${DAY} - ((extract(dow FROM ${DAY})::int - w.week_start + 7) % 7))`;

/** Billable time not on an invoice yet, per client: the "Ready to bill" list. */
export async function readyToBill(tx: Tx, ctx: WsCtx) {
  assertCan(ctx, "invoices.manage");
  return tx.q<{ client_id: string; client_name: string; seconds: number; amount_cents: number; first_day: string; last_day: string; fixed_cents: number }>(
    `WITH t AS (
       SELECT p.client_id, sum(${DURATION_SQL("e")})::float8 AS seconds, sum(${ENTRY_AMOUNT_SQL("e", "p")})::float8 AS amount,
              min(${DAY}) AS first_day, max(${DAY}) AS last_day
         FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN workspaces w ON w.id = e.workspace_id
        WHERE e.workspace_id = $1 AND e.deleted_at IS NULL AND e.ended_at IS NOT NULL AND e.billable AND e.invoice_id IS NULL
          AND p.client_id IS NOT NULL
        GROUP BY p.client_id
     ), f AS (
       SELECT p.client_id, sum(p.fixed_price_cents)::float8 AS fixed
         FROM projects p
        WHERE p.workspace_id = $1 AND p.billing_type = 'fixed' AND coalesce(p.fixed_price_cents, 0) > 0 AND p.client_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id
                           WHERE l.project_id = p.id AND l.kind = 'fixed' AND i.status <> 'void')
        GROUP BY p.client_id
     )
     SELECT c.id AS client_id, c.name AS client_name, coalesce(t.seconds, 0) AS seconds, coalesce(t.amount, 0) AS amount_cents,
            to_char(t.first_day, 'YYYY-MM-DD') AS first_day, to_char(t.last_day, 'YYYY-MM-DD') AS last_day, coalesce(f.fixed, 0) AS fixed_cents
       FROM clients c LEFT JOIN t ON t.client_id = c.id LEFT JOIN f ON f.client_id = c.id
      WHERE c.workspace_id = $1 AND (coalesce(t.seconds, 0) > 0 OR coalesce(f.fixed, 0) > 0)
      ORDER BY coalesce(t.amount, 0) + coalesce(f.fixed, 0) DESC`,
    [ctx.workspace.id],
  );
}

async function recalc(tx: Tx, invoiceId: string) {
  await tx.q(
    `UPDATE invoices i SET subtotal_cents = s.sub,
            tax_cents = round(greatest(0, s.sub - i.discount_cents) * i.tax_bp / 10000.0),
            total_cents = greatest(0, s.sub - i.discount_cents) + round(greatest(0, s.sub - i.discount_cents) * i.tax_bp / 10000.0),
            updated_at = now()
       FROM (SELECT coalesce(sum(amount_cents), 0) AS sub FROM invoice_lines WHERE invoice_id = $1) s
      WHERE i.id = $1`,
    [invoiceId],
  );
}

const hours = (sec: number) => Math.round((sec / 3600) * 100) / 100;

/** Builds a draft invoice for a client from unbilled billable time in a period. */
export async function createInvoice(
  tx: Tx,
  ctx: WsCtx,
  input: { clientId: string; from: string; to: string; onlyApproved?: boolean },
) {
  assertCan(ctx, "invoices.manage");
  if (input.from > input.to) throw new UserError("The start date is after the end date.", "from");
  const ws = ctx.workspace.id;
  const client = await tx.one<{ id: string; name: string }>(`SELECT id, name FROM clients WHERE id = $1 AND workspace_id = $2`, [input.clientId, ws]);
  if (!client) throw new NotFoundError("Client");

  const approved = input.onlyApproved
    ? `AND EXISTS (SELECT 1 FROM client_approvals a WHERE a.workspace_id = e.workspace_id AND a.client_id = p.client_id
                     AND a.status = 'approved' AND a.week_start = ${WEEK_OF})`
    : "";
  const entries = await tx.q<{ id: string; project_id: string; project_name: string; user_name: string; billing_type: "hourly" | "fixed"; rate_cents: number; seconds: number }>(
    `SELECT e.id, p.id AS project_id, p.name AS project_name, u.name AS user_name, coalesce(p.billing_type, 'hourly') AS billing_type,
            coalesce(e.rate_cents, 0) AS rate_cents, ${DURATION_SQL("e")}::float8 AS seconds
       FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN workspaces w ON w.id = e.workspace_id
       JOIN users u ON u.id = e.user_id
      WHERE e.workspace_id = $1 AND p.client_id = $2 AND e.deleted_at IS NULL AND e.ended_at IS NOT NULL
        AND e.billable AND e.invoice_id IS NULL AND ${DAY} BETWEEN $3::date AND $4::date ${approved}
      ORDER BY p.name, u.name, e.started_at
      FOR UPDATE OF e`,
    [ws, input.clientId, input.from, input.to],
  );

  // Hourly work: one line per project and person (and rate, if a person's rate changed).
  const groups = new Map<string, { project_id: string; name: string; person: string; rate: number; seconds: number }>();
  for (const e of entries.filter((x) => x.billing_type === "hourly")) {
    const k = `${e.project_id}:${e.user_name}:${e.rate_cents}`;
    const g = groups.get(k) ?? { project_id: e.project_id, name: e.project_name, person: e.user_name, rate: e.rate_cents, seconds: 0 };
    g.seconds += e.seconds;
    groups.set(k, g);
  }
  const lines: Omit<InvoiceLine, "id">[] = [];
  for (const g of groups.values()) {
    const qty = hours(g.seconds);
    if (qty <= 0) continue;
    lines.push({ position: lines.length, kind: "hours", project_id: g.project_id, description: `${g.name}, ${g.person}`, quantity: qty, unit_cents: g.rate, amount_cents: Math.round(qty * g.rate) });
  }
  // Fixed-price projects: their price, once ever (until that invoice is voided).
  const fixed = await tx.q<{ id: string; name: string; price: number }>(
    `SELECT p.id, p.name, p.fixed_price_cents AS price FROM projects p
      WHERE p.workspace_id = $1 AND p.client_id = $2 AND p.billing_type = 'fixed' AND coalesce(p.fixed_price_cents, 0) > 0
        AND NOT EXISTS (SELECT 1 FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id
                         WHERE l.project_id = p.id AND l.kind = 'fixed' AND i.status <> 'void')
      ORDER BY p.name`,
    [ws, input.clientId],
  );
  for (const f of fixed) {
    lines.push({ position: lines.length, kind: "fixed", project_id: f.id, description: `${f.name} (fixed price)`, quantity: 1, unit_cents: f.price, amount_cents: f.price });
  }
  if (lines.length === 0) {
    throw new UserError(
      input.onlyApproved
        ? `Nothing to bill for ${client.name} in weeks they approved between those dates.`
        : `Nothing unbilled for ${client.name} between those dates.`,
    );
  }

  const today = todayIn(ctx.workspace.timezone);
  const inv = await tx.one<{ id: string }>(
    `INSERT INTO invoices (workspace_id, client_id, issue_date, due_date, period_from, period_to, currency, tax_bp, created_by, notes)
     VALUES ($1,$2,$3::date,$4::date,$5::date,$6::date,$7,$8,$9,$10) RETURNING id`,
    [ws, input.clientId, today, addDays(today, ctx.workspace.invoice_terms_days), input.from, input.to, ctx.workspace.currency, ctx.workspace.invoice_tax_bp, ctx.userId, ctx.workspace.invoice_footer],
  );
  for (const l of lines) {
    await tx.q(
      `INSERT INTO invoice_lines (workspace_id, invoice_id, position, kind, project_id, description, quantity, unit_cents, amount_cents)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [ws, inv!.id, l.position, l.kind, l.project_id, l.description.slice(0, 500), l.quantity, l.unit_cents, l.amount_cents],
    );
  }
  // Every billable entry in range on these projects is now billed by this invoice.
  if (entries.length) await tx.q(`UPDATE time_entries SET invoice_id = $1 WHERE id = ANY($2::uuid[])`, [inv!.id, entries.map((e) => e.id)]);
  await recalc(tx, inv!.id);
  await audit(tx, { workspaceId: ws, actorId: ctx.userId, action: "invoice.created", targetType: "invoice", targetId: inv!.id, metadata: { client: client.name, entries: entries.length } });
  return inv!.id;
}

async function loadForChange(tx: Tx, ctx: WsCtx, id: string) {
  assertCan(ctx, "invoices.manage");
  const inv = await tx.one<{ id: string; status: InvoiceStatus; client_id: string; number: string | null; total_cents: number }>(
    `SELECT id, status, client_id, number, total_cents::float8 AS total_cents FROM invoices WHERE id = $1 AND workspace_id = $2 FOR UPDATE`,
    [id, ctx.workspace.id],
  );
  if (!inv) throw new NotFoundError("Invoice");
  return inv;
}

export type DraftInput = {
  issueDate: string;
  dueDate: string;
  discountCents: number;
  taxBp: number;
  notes: string | null;
  lines: { kind: "hours" | "fixed" | "custom"; projectId: string | null; description: string; quantity: number; unitCents: number }[];
};

/** Edits a draft: its lines, discount, tax, dates and notes. */
export async function saveDraft(tx: Tx, ctx: WsCtx, id: string, input: DraftInput) {
  const inv = await loadForChange(tx, ctx, id);
  if (inv.status !== "draft") throw new UserError("Only drafts can be edited. Void it and make a new one to change an issued invoice.");
  if (input.dueDate < input.issueDate) throw new UserError("The due date is before the issue date.", "dueDate");
  if (input.lines.length === 0) throw new UserError("Add at least one line.");
  if (input.lines.length > 200) throw new UserError("Keep invoices under 200 lines.");
  await tx.q(`DELETE FROM invoice_lines WHERE invoice_id = $1`, [id]);
  for (const [i, l] of input.lines.entries()) {
    const description = l.description.trim();
    if (!description) throw new UserError(`Line ${i + 1} needs a description.`);
    const qty = Math.round(l.quantity * 100) / 100;
    await tx.q(
      `INSERT INTO invoice_lines (workspace_id, invoice_id, position, kind, project_id, description, quantity, unit_cents, amount_cents)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [ctx.workspace.id, id, i, l.kind, l.projectId, description.slice(0, 500), qty, Math.round(l.unitCents), Math.round(qty * l.unitCents)],
    );
  }
  await tx.q(`UPDATE invoices SET issue_date = $2::date, due_date = $3::date, discount_cents = $4, tax_bp = $5, notes = $6 WHERE id = $1`, [
    id,
    input.issueDate,
    input.dueDate,
    Math.max(0, Math.round(input.discountCents)),
    input.taxBp,
    input.notes?.trim() || null,
  ]);
  await recalc(tx, id);
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "invoice.updated", targetType: "invoice", targetId: id });
}

/** Issues a draft: gives it the next number and tells the client's viewers. Returns the number. */
export async function issueInvoice(tx: Tx, ctx: WsCtx, id: string) {
  const inv = await loadForChange(tx, ctx, id);
  if (inv.status !== "draft") throw new UserError("This invoice was already issued.");
  if (inv.total_cents <= 0) throw new UserError("This invoice totals nothing. Add a line or remove the discount.");
  const w = await tx.one<{ invoice_prefix: string; n: number }>(
    `UPDATE workspaces SET invoice_next_number = invoice_next_number + 1 WHERE id = $1
     RETURNING invoice_prefix, invoice_next_number - 1 AS n`,
    [ctx.workspace.id],
  );
  let n = w!.n;
  let number = `${w!.invoice_prefix}${String(n).padStart(4, "0")}`;
  // Skip numbers already used (for example after the counter was set back by hand).
  while (await tx.one(`SELECT 1 FROM invoices WHERE workspace_id = $1 AND number = $2`, [ctx.workspace.id, number])) {
    n += 1;
    number = `${w!.invoice_prefix}${String(n).padStart(4, "0")}`;
    await tx.q(`UPDATE workspaces SET invoice_next_number = greatest(invoice_next_number, $2) WHERE id = $1`, [ctx.workspace.id, n + 1]);
  }
  await tx.q(`UPDATE invoices SET status = 'sent', number = $2, sent_at = now(), updated_at = now() WHERE id = $1`, [id, number]);
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "invoice.issued", targetType: "invoice", targetId: id, metadata: { number } });
  if (ctx.workspace.client_portal_amounts) {
    const viewers = await tx.q<{ user_id: string }>(
      `SELECT user_id FROM memberships WHERE workspace_id = $1 AND status = 'active' AND role = 'client_viewer' AND client_id = $2`,
      [ctx.workspace.id, inv.client_id],
    );
    for (const v of viewers) {
      await notify(tx, { workspaceId: ctx.workspace.id, userId: v.user_id, kind: "invoice_sent", title: `Invoice ${number} from ${ctx.workspace.name} is ready`, href: `/app/${ctx.workspace.slug}/invoices/${id}` });
    }
  }
  return number;
}

export async function setPaid(tx: Tx, ctx: WsCtx, id: string, paid: boolean) {
  const inv = await loadForChange(tx, ctx, id);
  if (paid) {
    if (inv.status !== "sent") throw new UserError(inv.status === "paid" ? "This invoice is already paid." : "Issue the invoice before marking it paid.");
    await tx.q(`UPDATE invoices SET status = 'paid', paid_at = now(), updated_at = now() WHERE id = $1`, [id]);
  } else {
    if (inv.status !== "paid") throw new UserError("This invoice isn't marked paid.");
    await tx.q(`UPDATE invoices SET status = 'sent', paid_at = NULL, updated_at = now() WHERE id = $1`, [id]);
  }
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: paid ? "invoice.paid" : "invoice.unpaid", targetType: "invoice", targetId: id, metadata: { number: inv.number } });
}

/** Voids an issued, unpaid invoice. Its time can be billed again. The number stays used. */
export async function voidInvoice(tx: Tx, ctx: WsCtx, id: string) {
  const inv = await loadForChange(tx, ctx, id);
  if (inv.status === "draft") throw new UserError("Drafts are deleted, not voided.");
  if (inv.status === "paid") throw new UserError("Mark it unpaid first, then void it.");
  if (inv.status === "void") throw new UserError("This invoice is already void.");
  await tx.q(`UPDATE time_entries SET invoice_id = NULL WHERE invoice_id = $1`, [id]);
  await tx.q(`UPDATE invoices SET status = 'void', voided_at = now(), updated_at = now() WHERE id = $1`, [id]);
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "invoice.voided", targetType: "invoice", targetId: id, metadata: { number: inv.number } });
}

export async function deleteDraft(tx: Tx, ctx: WsCtx, id: string) {
  const inv = await loadForChange(tx, ctx, id);
  if (inv.status !== "draft") throw new UserError("Only drafts can be deleted. Void an issued invoice instead.");
  await tx.q(`UPDATE time_entries SET invoice_id = NULL WHERE invoice_id = $1`, [id]);
  await tx.q(`DELETE FROM invoices WHERE id = $1`, [id]);
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "invoice.deleted", targetType: "invoice", targetId: id });
}

/** The time entries an invoice bills, for its detail page. */
export async function invoiceEntries(tx: Tx, ctx: WsCtx, id: string) {
  clientScope(ctx);
  return tx.q<{ id: string; day: string; user_name: string; project_name: string; description: string; seconds: number }>(
    `SELECT e.id, to_char(${DAY}, 'YYYY-MM-DD') AS day, u.name AS user_name, p.name AS project_name, e.description, ${DURATION_SQL("e")}::float8 AS seconds
       FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN users u ON u.id = e.user_id JOIN workspaces w ON w.id = e.workspace_id
      WHERE e.invoice_id = $1 AND e.workspace_id = $2 AND e.deleted_at IS NULL
      ORDER BY e.started_at LIMIT 1000`,
    [id, ctx.workspace.id],
  );
}
