import "server-only";
import type { Tx } from "../db";
import { can } from "@/lib/roles";
import { DURATION_SQL, ENTRY_AMOUNT_SQL, assertCan, type WsCtx } from "./workspace";

export type ReportFilters = {
  from: string; // YYYY-MM-DD, inclusive, workspace time zone
  to: string; // YYYY-MM-DD, inclusive
  clientIds?: string[];
  projectIds?: string[];
  userIds?: string[];
  billable?: "all" | "billable" | "nonbillable";
};

export type GroupBy = "project" | "client" | "member" | "day" | "week" | "task";

/**
 * Builds the WHERE clause for report queries. Scope rules:
 *  - client viewers only ever see their own client's projects
 *  - people without reports.view_all only see their own time
 */
function scope(ctx: WsCtx, f: ReportFilters, startIndex = 1) {
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length + startIndex - 1}`;
  };
  const where = [
    `e.workspace_id = ${p(ctx.workspace.id)}`,
    `e.deleted_at IS NULL`,
    `(e.started_at AT TIME ZONE w.timezone)::date BETWEEN ${p(f.from)}::date AND ${p(f.to)}::date`,
  ];
  if (ctx.role === "client_viewer") where.push(`pr.client_id = ${p(ctx.clientId)}::uuid`);
  else if (!can(ctx.role, "reports.view_all")) where.push(`e.user_id = ${p(ctx.userId)}::uuid`);
  if (f.clientIds?.length) where.push(`pr.client_id = ANY(${p(f.clientIds)}::uuid[])`);
  if (f.projectIds?.length) where.push(`e.project_id = ANY(${p(f.projectIds)}::uuid[])`);
  if (f.userIds?.length) where.push(`e.user_id = ANY(${p(f.userIds)}::uuid[])`);
  if (f.billable === "billable") where.push(`e.billable`);
  if (f.billable === "nonbillable") where.push(`NOT e.billable`);
  return { where: where.join(" AND "), params };
}

const FROM = `FROM time_entries e
  JOIN workspaces w ON w.id = e.workspace_id
  JOIN users u ON u.id = e.user_id
  LEFT JOIN projects pr ON pr.id = e.project_id
  LEFT JOIN clients c ON c.id = pr.client_id
  LEFT JOIN tasks t ON t.id = e.task_id`;

const GROUP_EXPR: Record<GroupBy, { key: string; label: string; color?: string }> = {
  project: { key: "coalesce(e.project_id::text, 'none')", label: "coalesce(pr.name, 'No project')", color: "coalesce(pr.color, 'ink')" },
  client: { key: "coalesce(c.id::text, 'none')", label: "coalesce(c.name, 'No client')" },
  member: { key: "e.user_id::text", label: "u.name" },
  task: { key: "coalesce(e.task_id::text, 'none')", label: "coalesce(t.name, 'No task')" },
  day: { key: "to_char((e.started_at AT TIME ZONE w.timezone)::date, 'YYYY-MM-DD')", label: "to_char((e.started_at AT TIME ZONE w.timezone)::date, 'YYYY-MM-DD')" },
  week: {
    key: "to_char((e.started_at AT TIME ZONE w.timezone)::date - ((extract(dow FROM (e.started_at AT TIME ZONE w.timezone))::int - w.week_start + 7) % 7), 'YYYY-MM-DD')",
    label: "to_char((e.started_at AT TIME ZONE w.timezone)::date - ((extract(dow FROM (e.started_at AT TIME ZONE w.timezone))::int - w.week_start + 7) % 7), 'YYYY-MM-DD')",
  },
};

export type ReportGroupRow = {
  key: string;
  label: string;
  color: string | null;
  seconds: number;
  billable_seconds: number;
  amount_cents: number;
  entries: number;
};

export async function reportSummary(tx: Tx, ctx: WsCtx, f: ReportFilters, groupBy: GroupBy) {
  if (ctx.role === "freelancer" && groupBy === "member") groupBy = "project";
  const { where, params } = scope(ctx, f);
  const g = GROUP_EXPR[groupBy];
  const rows = await tx.q<ReportGroupRow>(
    `SELECT ${g.key} AS key, ${g.label} AS label, ${g.color ?? "NULL"} AS color,
            sum(${DURATION_SQL("e")})::float8 AS seconds,
            coalesce(sum(${DURATION_SQL("e")}) FILTER (WHERE e.billable), 0)::float8 AS billable_seconds,
            coalesce(sum(${ENTRY_AMOUNT_SQL("e", "pr")}), 0)::float8 AS amount_cents,
            count(*)::int AS entries
       ${FROM} WHERE ${where}
      GROUP BY 1, 2, 3
      ORDER BY ${groupBy === "day" || groupBy === "week" ? "1" : "4 DESC"}`,
    params,
  );
  // Fixed-price projects count once, at their price, when they have billable
  // time in the report. Shown on the project and client rows; for other
  // groupings they're only in the total (and fixed_cents says how much).
  const fixed = await tx.q<{ project_id: string; client_id: string | null; cents: number }>(
    `SELECT pr.id AS project_id, pr.client_id, coalesce(pr.fixed_price_cents, 0)::float8 AS cents
       FROM projects pr WHERE pr.billing_type = 'fixed' AND pr.id IN (SELECT DISTINCT e.project_id ${FROM} WHERE ${where} AND e.billable)`,
    params,
  );
  const fixedCents = fixed.reduce((n, f) => n + f.cents, 0);
  if (groupBy === "project" || groupBy === "client") {
    for (const f of fixed) {
      const key = groupBy === "project" ? f.project_id : (f.client_id ?? "none");
      const row = rows.find((r) => r.key === key);
      if (row) row.amount_cents += f.cents;
    }
  }
  const showMoney = can(ctx.role, "rates.view");
  if (!showMoney) rows.forEach((r) => (r.amount_cents = 0));
  const totals = rows.reduce(
    (a, r) => ({
      seconds: a.seconds + r.seconds,
      billable_seconds: a.billable_seconds + r.billable_seconds,
      amount_cents: a.amount_cents + r.amount_cents,
      entries: a.entries + r.entries,
      fixed_cents: a.fixed_cents,
    }),
    { seconds: 0, billable_seconds: 0, amount_cents: 0, entries: 0, fixed_cents: showMoney ? fixedCents : 0 },
  );
  if (showMoney && groupBy !== "project" && groupBy !== "client") totals.amount_cents += fixedCents;
  return { rows, totals };
}

export type ReportEntry = {
  id: string;
  day: string;
  started_at: Date;
  ended_at: Date | null;
  user_name: string;
  client_name: string | null;
  project_name: string | null;
  task_name: string | null;
  description: string;
  billable: boolean;
  seconds: number;
  amount_cents: number;
};

export async function reportEntries(tx: Tx, ctx: WsCtx, f: ReportFilters, limit = 5000) {
  const { where, params } = scope(ctx, f);
  const rows = await tx.q<ReportEntry>(
    `SELECT e.id, to_char((e.started_at AT TIME ZONE w.timezone)::date, 'YYYY-MM-DD') AS day, e.started_at, e.ended_at,
            u.name AS user_name, c.name AS client_name, pr.name AS project_name, t.name AS task_name, e.description, e.billable,
            ${DURATION_SQL("e")}::float8 AS seconds,
            ${ENTRY_AMOUNT_SQL("e", "pr")}::float8 AS amount_cents
       ${FROM} WHERE ${where}
      ORDER BY e.started_at
      LIMIT ${Math.min(Math.max(1, limit), 20000)}`,
    params,
  );
  if (!can(ctx.role, "rates.view")) rows.forEach((r) => (r.amount_cents = 0));
  return rows;
}

/* ------------------------------------------------------------------------- */
/* Dashboard                                                                  */
/* ------------------------------------------------------------------------- */

export async function dashboard(tx: Tx, ctx: WsCtx) {
  const teamView = can(ctx.role, "reports.view_all");
  const who = teamView ? null : ctx.userId;
  const ws = ctx.workspace.id;

  const totals = await tx.one<{
    today: number;
    week: number;
    month: number;
    week_billable: number;
    month_billable: number;
    all_time: number;
  }>(
    `WITH b AS (
       SELECT (now() AT TIME ZONE w.timezone)::date AS today,
              (now() AT TIME ZONE w.timezone)::date - ((extract(dow FROM (now() AT TIME ZONE w.timezone))::int - w.week_start + 7) % 7) AS week_start,
              date_trunc('month', (now() AT TIME ZONE w.timezone))::date AS month_start, w.timezone
         FROM workspaces w WHERE w.id = $1
     )
     SELECT coalesce(sum(d) FILTER (WHERE day = b.today), 0)::float8 AS today,
            coalesce(sum(d) FILTER (WHERE day >= b.week_start), 0)::float8 AS week,
            coalesce(sum(d) FILTER (WHERE day >= b.month_start), 0)::float8 AS month,
            coalesce(sum(d) FILTER (WHERE day >= b.week_start AND billable), 0)::float8 AS week_billable,
            coalesce(sum(d) FILTER (WHERE day >= b.month_start AND billable), 0)::float8 AS month_billable,
            coalesce(sum(d), 0)::float8 AS all_time
       FROM b LEFT JOIN LATERAL (
         SELECT ${DURATION_SQL("e")} AS d, e.billable, (e.started_at AT TIME ZONE b.timezone)::date AS day
           FROM time_entries e WHERE e.workspace_id = $1 AND e.deleted_at IS NULL AND ($2::uuid IS NULL OR e.user_id = $2)
       ) x ON true`,
    [ws, who],
  );

  const lastDays = await tx.q<{ day: string; seconds: number; billable_seconds: number }>(
    `SELECT to_char(d::date, 'YYYY-MM-DD') AS day,
            coalesce(sum(${DURATION_SQL("e")}), 0)::float8 AS seconds,
            coalesce(sum(${DURATION_SQL("e")}) FILTER (WHERE e.billable), 0)::float8 AS billable_seconds
       FROM workspaces w
       CROSS JOIN generate_series((now() AT TIME ZONE w.timezone)::date - 13, (now() AT TIME ZONE w.timezone)::date, interval '1 day') d
       LEFT JOIN time_entries e ON e.workspace_id = w.id AND e.deleted_at IS NULL
            AND (e.started_at AT TIME ZONE w.timezone)::date = d::date AND ($2::uuid IS NULL OR e.user_id = $2)
      WHERE w.id = $1
      GROUP BY d ORDER BY d`,
    [ws, who],
  );

  const running = teamView
    ? await tx.q<{ user_id: string; user_name: string; project_name: string | null; description: string; started_at: Date; paused: boolean; seconds: number }>(
        `SELECT e.user_id, u.name AS user_name, p.name AS project_name, e.description, e.started_at, (e.pause_started_at IS NOT NULL) AS paused,
                ${DURATION_SQL("e")}::float8 AS seconds
           FROM time_entries e JOIN users u ON u.id = e.user_id LEFT JOIN projects p ON p.id = e.project_id
          WHERE e.workspace_id = $1 AND e.ended_at IS NULL AND e.deleted_at IS NULL ORDER BY e.started_at`,
        [ws],
      )
    : [];

  const team = teamView
    ? await tx.q<{ user_id: string; name: string; avatar_updated_at: Date | null; week_seconds: number; billable_seconds: number; last_entry_at: Date | null }>(
        `SELECT m.user_id, u.name, u.avatar_updated_at,
                coalesce(sum(${DURATION_SQL("e")}) FILTER (WHERE e.id IS NOT NULL), 0)::float8 AS week_seconds,
                coalesce(sum(${DURATION_SQL("e")}) FILTER (WHERE e.billable), 0)::float8 AS billable_seconds,
                max(e.started_at) AS last_entry_at
           FROM memberships m JOIN users u ON u.id = m.user_id JOIN workspaces w ON w.id = m.workspace_id
           LEFT JOIN time_entries e ON e.workspace_id = m.workspace_id AND e.user_id = m.user_id AND e.deleted_at IS NULL
                AND (e.started_at AT TIME ZONE w.timezone)::date >=
                    (now() AT TIME ZONE w.timezone)::date - ((extract(dow FROM (now() AT TIME ZONE w.timezone))::int - w.week_start + 7) % 7)
          WHERE m.workspace_id = $1 AND m.status = 'active' AND m.role <> 'client_viewer'
          GROUP BY m.user_id, u.name, u.avatar_updated_at ORDER BY 4 DESC, u.name`,
        [ws],
      )
    : [];

  const projects = await tx.q<{
    id: string;
    name: string;
    color: string;
    client_name: string | null;
    budget_minutes: number | null;
    budget_cents: number | null;
    deadline: string | null;
    tracked_seconds: number;
    amount_cents: number;
    week_seconds: number;
  }>(
    `SELECT p.id, p.name, p.color, c.name AS client_name, p.budget_minutes, p.budget_cents, to_char(p.deadline,'YYYY-MM-DD') AS deadline,
            coalesce(sum(${DURATION_SQL("e")}), 0)::float8 AS tracked_seconds,
            (CASE WHEN p.billing_type = 'fixed' THEN coalesce(p.fixed_price_cents, 0)
                  ELSE coalesce(sum(${ENTRY_AMOUNT_SQL("e", "p")}), 0) END)::float8 AS amount_cents,
            coalesce(sum(${DURATION_SQL("e")}) FILTER (WHERE e.started_at > now() - interval '7 days'), 0)::float8 AS week_seconds
       FROM projects p LEFT JOIN clients c ON c.id = p.client_id
       LEFT JOIN time_entries e ON e.project_id = p.id AND e.deleted_at IS NULL AND ($2::uuid IS NULL OR e.user_id = $2)
      WHERE p.workspace_id = $1 AND p.archived_at IS NULL
      GROUP BY p.id, c.name
      ORDER BY (p.budget_minutes IS NULL AND p.budget_cents IS NULL), 10 DESC, lower(p.name)
      LIMIT 8`,
    [ws, who],
  );
  if (!can(ctx.role, "rates.view")) projects.forEach((p) => {
    p.amount_cents = 0;
    p.budget_cents = null;
  });

  const activeMembers = await tx.one<{ n: number; total: number }>(
    `SELECT count(DISTINCT e.user_id) FILTER (WHERE e.started_at > now() - interval '7 days')::int AS n,
            (SELECT count(*)::int FROM memberships WHERE workspace_id = $1 AND status = 'active' AND role <> 'client_viewer') AS total
       FROM time_entries e WHERE e.workspace_id = $1 AND e.deleted_at IS NULL`,
    [ws],
  );

  return { teamView, totals: totals!, lastDays, running, team, projects, activeMembers: activeMembers! };
}

export function assertCanExport(ctx: WsCtx) {
  if (ctx.role === "client_viewer") return;
  assertCan(ctx, "time.track");
}
