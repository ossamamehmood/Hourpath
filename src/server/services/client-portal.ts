import "server-only";
import type { Tx } from "../db";
import { ForbiddenError, NotFoundError, UserError } from "../errors";
import { can } from "@/lib/roles";
import { addDays, todayIn, weekStartOf } from "@/lib/format";
import { audit } from "./audit";
import { notify } from "./notifications";
import { DURATION_SQL, ENTRY_AMOUNT_SQL, type WsCtx } from "./workspace";

/**
 * The client portal: what a client viewer sees of the work done for their
 * client. Everything here is read-only for them, except signing off a week
 * and commenting on slots (see slot-comments.ts).
 *
 * Scope rule: only time on projects that belong to ctx.clientId, ever.
 */

export function portalClientId(ctx: WsCtx): string {
  if (ctx.role !== "client_viewer" || !ctx.clientId) throw new ForbiddenError();
  return ctx.clientId;
}

/** Client viewers see their own client; managers can look at any client. */
function clientFor(ctx: WsCtx, clientId?: string): string {
  if (ctx.role === "client_viewer") {
    if (!ctx.clientId || (clientId && clientId !== ctx.clientId)) throw new NotFoundError("Client");
    return ctx.clientId;
  }
  if (!can(ctx.role, "time.view_all") || !clientId) throw new ForbiddenError();
  return clientId;
}

/** Amounts are visible to managers who see rates, and to clients when the workspace allows it. */
export function seesAmounts(ctx: WsCtx) {
  return ctx.role === "client_viewer" ? ctx.workspace.client_portal_amounts : can(ctx.role, "rates.view");
}

export type PortalProject = {
  id: string;
  name: string;
  color: string;
  billing_type: "hourly" | "fixed";
  fixed_price_cents: number | null;
  budget_minutes: number | null;
  budget_cents: number | null;
  deadline: string | null;
  archived: boolean;
  tracked_seconds: number;
  billable_seconds: number;
  week_seconds: number;
  amount_cents: number;
  last_at: Date | null;
};

export type PortalPerson = { user_id: string; name: string; avatar_at: Date | null; week_seconds: number; total_seconds: number; last_at: Date | null; running: boolean };

export type PortalEntry = {
  id: string;
  user_id: string;
  user_name: string;
  project_name: string;
  project_color: string;
  description: string;
  started_at: Date;
  ended_at: Date | null;
  seconds: number;
  day: string;
};

export type ClientDecision = {
  week_start: string;
  status: "approved" | "changes_requested";
  note: string | null;
  decided_by_name: string | null;
  decided_at: Date;
};

export async function portalOverview(tx: Tx, ctx: WsCtx, opts: { clientId?: string } = {}) {
  const clientId = clientFor(ctx, opts.clientId);
  const ws = ctx.workspace.id;
  const tz = ctx.workspace.timezone;
  const today = todayIn(tz);
  const weekStart = weekStartOf(today, ctx.workspace.week_start);
  const monthStart = `${today.slice(0, 8)}01`;
  const amounts = seesAmounts(ctx);

  const client = await tx.one<{ id: string; name: string }>(`SELECT id, name FROM clients WHERE id = $1 AND workspace_id = $2`, [clientId, ws]);
  if (!client) throw new NotFoundError("Client");

  const day = `(e.started_at AT TIME ZONE w.timezone)::date`;
  const projects = await tx.q<PortalProject>(
    `SELECT p.id, p.name, p.color, p.billing_type, p.fixed_price_cents, p.budget_minutes, p.budget_cents,
            to_char(p.deadline, 'YYYY-MM-DD') AS deadline, p.archived_at IS NOT NULL AS archived,
            coalesce(t.tracked, 0)::float8 AS tracked_seconds, coalesce(t.billable, 0)::float8 AS billable_seconds,
            coalesce(t.week, 0)::float8 AS week_seconds,
            (CASE WHEN p.billing_type = 'fixed' THEN coalesce(p.fixed_price_cents, 0) ELSE coalesce(t.amount, 0) END)::float8 AS amount_cents,
            t.last_at
       FROM projects p
       JOIN workspaces w ON w.id = p.workspace_id
       LEFT JOIN LATERAL (
         SELECT sum(${DURATION_SQL("e")}) AS tracked,
                sum(${DURATION_SQL("e")}) FILTER (WHERE e.billable) AS billable,
                sum(${DURATION_SQL("e")}) FILTER (WHERE ${day} >= $3::date) AS week,
                sum(${ENTRY_AMOUNT_SQL("e", "p")}) AS amount,
                max(coalesce(e.ended_at, now())) AS last_at
           FROM time_entries e WHERE e.project_id = p.id AND e.deleted_at IS NULL
       ) t ON true
      WHERE p.workspace_id = $1 AND p.client_id = $2
      ORDER BY p.archived_at NULLS FIRST, t.last_at DESC NULLS LAST, lower(p.name)`,
    [ws, clientId, weekStart],
  );

  const totals = (await tx.one<{ all: number; billable: number; week: number; month: number; hourly_amount: number; week_amount: number; month_amount: number }>(
    `SELECT coalesce(sum(${DURATION_SQL("e")}), 0)::float8 AS all,
            coalesce(sum(${DURATION_SQL("e")}) FILTER (WHERE e.billable), 0)::float8 AS billable,
            coalesce(sum(${DURATION_SQL("e")}) FILTER (WHERE ${day} >= $3::date), 0)::float8 AS week,
            coalesce(sum(${DURATION_SQL("e")}) FILTER (WHERE ${day} >= $4::date), 0)::float8 AS month,
            coalesce(sum(${ENTRY_AMOUNT_SQL("e", "p")}), 0)::float8 AS hourly_amount,
            coalesce(sum(${ENTRY_AMOUNT_SQL("e", "p")}) FILTER (WHERE ${day} >= $3::date), 0)::float8 AS week_amount,
            coalesce(sum(${ENTRY_AMOUNT_SQL("e", "p")}) FILTER (WHERE ${day} >= $4::date), 0)::float8 AS month_amount
       FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN workspaces w ON w.id = e.workspace_id
      WHERE e.workspace_id = $1 AND p.client_id = $2 AND e.deleted_at IS NULL`,
    [ws, clientId, weekStart, monthStart],
  ))!;
  const fixed = projects.filter((p) => p.billing_type === "fixed").reduce((n, p) => n + (p.fixed_price_cents ?? 0), 0);

  const daily = await tx.q<{ day: string; seconds: number }>(
    `SELECT to_char(${day}, 'YYYY-MM-DD') AS day, sum(${DURATION_SQL("e")})::float8 AS seconds
       FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN workspaces w ON w.id = e.workspace_id
      WHERE e.workspace_id = $1 AND p.client_id = $2 AND e.deleted_at IS NULL AND ${day} BETWEEN $3::date AND $4::date
      GROUP BY 1`,
    [ws, clientId, addDays(today, -13), today],
  );
  const dayMap = new Map(daily.map((d) => [d.day, d.seconds]));
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d = addDays(today, i - 13);
    return { day: d, seconds: dayMap.get(d) ?? 0 };
  });

  const people = await tx.q<PortalPerson>(
    `SELECT u.id AS user_id, u.name, u.avatar_updated_at AS avatar_at,
            coalesce(sum(${DURATION_SQL("e")}) FILTER (WHERE ${day} >= $3::date), 0)::float8 AS week_seconds,
            sum(${DURATION_SQL("e")})::float8 AS total_seconds,
            max(coalesce(e.ended_at, now())) AS last_at,
            bool_or(e.ended_at IS NULL) AS running
       FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN users u ON u.id = e.user_id
       JOIN workspaces w ON w.id = e.workspace_id
      WHERE e.workspace_id = $1 AND p.client_id = $2 AND e.deleted_at IS NULL
      GROUP BY u.id, u.name, u.avatar_updated_at
      ORDER BY bool_or(e.ended_at IS NULL) DESC, max(coalesce(e.ended_at, now())) DESC
      LIMIT 24`,
    [ws, clientId, weekStart],
  );

  const recent = await tx.q<PortalEntry>(
    `SELECT e.id, e.user_id, u.name AS user_name, p.name AS project_name, p.color AS project_color, e.description,
            e.started_at, e.ended_at, ${DURATION_SQL("e")}::float8 AS seconds, to_char(${day}, 'YYYY-MM-DD') AS day
       FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN users u ON u.id = e.user_id
       JOIN workspaces w ON w.id = e.workspace_id
      WHERE e.workspace_id = $1 AND p.client_id = $2 AND e.deleted_at IS NULL
      ORDER BY e.started_at DESC LIMIT 10`,
    [ws, clientId],
  );

  const decisions = await recentDecisions(tx, ctx, clientId, 6);
  const openRequests = await tx.one<{ n: number }>(
    `SELECT count(*)::int AS n FROM slot_comments sc
      WHERE sc.workspace_id = $1 AND sc.kind = 'removal_request' AND sc.resolved_at IS NULL
        AND EXISTS (SELECT 1 FROM time_entries e JOIN projects p ON p.id = e.project_id
                     WHERE e.workspace_id = sc.workspace_id AND e.user_id = sc.user_id AND p.client_id = $2
                       AND e.started_at < sc.slot_start + interval '10 minutes' AND coalesce(e.ended_at, 'infinity') > sc.slot_start)`,
    [ws, clientId],
  );

  if (!amounts) {
    projects.forEach((p) => {
      p.amount_cents = 0;
      p.fixed_price_cents = null;
      p.budget_cents = null;
    });
  }

  return {
    client,
    today,
    weekStart,
    amounts,
    details: ctx.role !== "client_viewer" || ctx.workspace.client_portal_details,
    totals: {
      allSeconds: totals.all,
      billableSeconds: totals.billable,
      weekSeconds: totals.week,
      monthSeconds: totals.month,
      billedCents: amounts ? Math.round(totals.hourly_amount + fixed) : 0,
      weekCents: amounts ? Math.round(totals.week_amount) : 0,
      monthCents: amounts ? Math.round(totals.month_amount) : 0,
    },
    projects,
    last14,
    people,
    recent,
    decisions,
    openRequests: openRequests?.n ?? 0,
  };
}

export async function recentDecisions(tx: Tx, ctx: WsCtx, clientId: string, limit = 8) {
  return tx.q<ClientDecision>(
    `SELECT to_char(a.week_start, 'YYYY-MM-DD') AS week_start, a.status, a.note, u.name AS decided_by_name, a.decided_at
       FROM client_approvals a LEFT JOIN users u ON u.id = a.decided_by
      WHERE a.workspace_id = $1 AND a.client_id = $2
      ORDER BY a.week_start DESC LIMIT $3`,
    [ctx.workspace.id, clientId, limit],
  );
}

export type ClientWeekRow = { user_id: string; user_name: string; project_id: string; project_name: string; project_color: string; days: number[]; total: number; amount_cents: number };

/** One week of work for a client: person and project by day, the entries, and the client's decision. */
export async function clientWeek(tx: Tx, ctx: WsCtx, opts: { weekStart: string; clientId?: string }) {
  const clientId = clientFor(ctx, opts.clientId);
  const ws = ctx.workspace.id;
  const from = weekStartOf(opts.weekStart, ctx.workspace.week_start);
  const to = addDays(from, 6);
  const day = `(e.started_at AT TIME ZONE w.timezone)::date`;
  const cells = await tx.q<{ user_id: string; user_name: string; project_id: string; project_name: string; project_color: string; day: string; seconds: number; amount: number }>(
    `SELECT e.user_id, u.name AS user_name, p.id AS project_id, p.name AS project_name, p.color AS project_color,
            to_char(${day}, 'YYYY-MM-DD') AS day, sum(${DURATION_SQL("e")})::float8 AS seconds,
            sum(${ENTRY_AMOUNT_SQL("e", "p")})::float8 AS amount
       FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN users u ON u.id = e.user_id
       JOIN workspaces w ON w.id = e.workspace_id
      WHERE e.workspace_id = $1 AND p.client_id = $2 AND e.deleted_at IS NULL AND ${day} BETWEEN $3::date AND $4::date
      GROUP BY 1, 2, 3, 4, 5, 6`,
    [ws, clientId, from, to],
  );
  const amounts = seesAmounts(ctx);
  const rows = new Map<string, ClientWeekRow>();
  for (const c of cells) {
    const k = `${c.user_id}:${c.project_id}`;
    if (!rows.has(k)) {
      rows.set(k, { user_id: c.user_id, user_name: c.user_name, project_id: c.project_id, project_name: c.project_name, project_color: c.project_color, days: [0, 0, 0, 0, 0, 0, 0], total: 0, amount_cents: 0 });
    }
    const r = rows.get(k)!;
    const i = Math.round((Date.parse(`${c.day}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
    if (i >= 0 && i < 7) r.days[i] += c.seconds;
    r.total += c.seconds;
    r.amount_cents += amounts ? c.amount : 0;
  }
  const list = [...rows.values()].sort((a, b) => a.user_name.localeCompare(b.user_name) || a.project_name.localeCompare(b.project_name));
  const entries = await tx.q<PortalEntry>(
    `SELECT e.id, e.user_id, u.name AS user_name, p.name AS project_name, p.color AS project_color, e.description,
            e.started_at, e.ended_at, ${DURATION_SQL("e")}::float8 AS seconds, to_char(${day}, 'YYYY-MM-DD') AS day
       FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN users u ON u.id = e.user_id
       JOIN workspaces w ON w.id = e.workspace_id
      WHERE e.workspace_id = $1 AND p.client_id = $2 AND e.deleted_at IS NULL AND ${day} BETWEEN $3::date AND $4::date
      ORDER BY e.started_at DESC LIMIT 200`,
    [ws, clientId, from, to],
  );
  const decision = await tx.one<ClientDecision>(
    `SELECT to_char(a.week_start, 'YYYY-MM-DD') AS week_start, a.status, a.note, u.name AS decided_by_name, a.decided_at
       FROM client_approvals a LEFT JOIN users u ON u.id = a.decided_by
      WHERE a.workspace_id = $1 AND a.client_id = $2 AND a.week_start = $3::date`,
    [ws, clientId, from],
  );
  const dayTotals = [0, 1, 2, 3, 4, 5, 6].map((i) => list.reduce((n, r) => n + r.days[i], 0));
  return {
    from,
    to,
    rows: list,
    entries,
    dayTotals,
    totalSeconds: list.reduce((n, r) => n + r.total, 0),
    amountCents: Math.round(list.reduce((n, r) => n + r.amount_cents, 0)),
    amounts,
    decision: decision ?? null,
  };
}

/** The client signs off a week, or asks for changes with a note. */
export async function decideClientWeek(
  tx: Tx,
  ctx: WsCtx,
  input: { weekStart: string; status: "approved" | "changes_requested" | "undo"; note?: string | null },
) {
  const clientId = portalClientId(ctx);
  const from = weekStartOf(input.weekStart, ctx.workspace.week_start);
  if (from !== input.weekStart) throw new UserError("That isn't the start of a week.");
  if (from > todayIn(ctx.workspace.timezone)) throw new UserError("This week hasn't started yet.");
  const note = input.note?.trim() || null;
  if (input.status === "changes_requested" && !note) throw new UserError("Say what needs to change, so the team can fix it.", "note");
  const ws = ctx.workspace.id;

  if (input.status === "undo") {
    await tx.q(`DELETE FROM client_approvals WHERE workspace_id = $1 AND client_id = $2 AND week_start = $3::date`, [ws, clientId, from]);
  } else {
    await tx.q(
      `INSERT INTO client_approvals (workspace_id, client_id, week_start, status, note, decided_by)
       VALUES ($1, $2, $3::date, $4, $5, $6)
       ON CONFLICT (workspace_id, client_id, week_start)
       DO UPDATE SET status = $4, note = $5, decided_by = $6, decided_at = now()`,
      [ws, clientId, from, input.status, note, ctx.userId],
    );
  }
  await audit(tx, {
    workspaceId: ws,
    actorId: ctx.userId,
    action: input.status === "approved" ? "client.week_approved" : input.status === "undo" ? "client.week_reopened" : "client.week_changes_requested",
    targetType: "client",
    targetId: clientId,
    metadata: { weekStart: from },
  });
  if (input.status === "undo") return;

  const client = await tx.one<{ name: string }>(`SELECT name FROM clients WHERE id = $1`, [clientId]);
  const managers = await tx.q<{ user_id: string }>(
    `SELECT user_id FROM memberships WHERE workspace_id = $1 AND status = 'active' AND role IN ('owner','admin','manager')`,
    [ws],
  );
  const title =
    input.status === "approved"
      ? `${client?.name ?? "A client"} approved the hours for the week of ${from}`
      : `${client?.name ?? "A client"} asked for changes to the week of ${from}: ${note}`;
  for (const m of managers) {
    await notify(tx, { workspaceId: ws, userId: m.user_id, kind: `client_${input.status}`, title, href: `/app/${ctx.workspace.slug}/clients/${clientId}?week=${from}` });
  }
}

/** People who have tracked time on this client's projects, most recent first. */
export async function clientPeople(tx: Tx, ctx: WsCtx) {
  const clientId = portalClientId(ctx);
  return tx.q<{ user_id: string; name: string }>(
    `SELECT u.id AS user_id, u.name
       FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN users u ON u.id = e.user_id
      WHERE e.workspace_id = $1 AND p.client_id = $2 AND e.deleted_at IS NULL
      GROUP BY u.id, u.name ORDER BY max(e.started_at) DESC`,
    [ctx.workspace.id, clientId],
  );
}

/** The most recent day this person worked on the client's projects, as YYYY-MM-DD. */
export async function lastClientDay(tx: Tx, ctx: WsCtx, userId: string) {
  const clientId = portalClientId(ctx);
  const r = await tx.one<{ day: string }>(
    `SELECT to_char((e.started_at AT TIME ZONE w.timezone)::date, 'YYYY-MM-DD') AS day
       FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN workspaces w ON w.id = e.workspace_id
      WHERE e.workspace_id = $1 AND p.client_id = $2 AND e.user_id = $3 AND e.deleted_at IS NULL
      ORDER BY e.started_at DESC LIMIT 1`,
    [ctx.workspace.id, clientId, userId],
  );
  return r?.day ?? null;
}
