import "server-only";
import type { Tx } from "../db";
import { hashPassword, randomToken, sha256, verifyPassword } from "../crypto";
import { NotFoundError, UserError } from "../errors";
import { assertCan, DURATION_SQL, type WsCtx } from "./workspace";
import { audit } from "./audit";

export type ShareLinkRow = {
  id: string;
  title: string;
  token_hint: string;
  client_id: string | null;
  client_name: string | null;
  project_id: string | null;
  project_name: string | null;
  date_from: string;
  date_to: string;
  show_members: boolean;
  show_descriptions: boolean;
  show_amounts: boolean;
  has_password: boolean;
  expires_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
  created_by_name: string;
  views: number;
  last_viewed_at: Date | null;
};

export async function listShareLinks(tx: Tx, ctx: WsCtx) {
  assertCan(ctx, "share.manage");
  return tx.q<ShareLinkRow>(
    `SELECT s.id, s.title, s.token_hint, s.client_id, c.name AS client_name, s.project_id, p.name AS project_name,
            to_char(s.date_from,'YYYY-MM-DD') AS date_from, to_char(s.date_to,'YYYY-MM-DD') AS date_to,
            s.show_members, s.show_descriptions, s.show_amounts, (s.password_hash IS NOT NULL) AS has_password,
            s.expires_at, s.revoked_at, s.created_at, u.name AS created_by_name,
            (SELECT count(*)::int FROM share_link_access a WHERE a.share_link_id = s.id AND a.outcome = 'viewed') AS views,
            (SELECT max(accessed_at) FROM share_link_access a WHERE a.share_link_id = s.id AND a.outcome = 'viewed') AS last_viewed_at
       FROM share_links s LEFT JOIN clients c ON c.id = s.client_id LEFT JOIN projects p ON p.id = s.project_id
       JOIN users u ON u.id = s.created_by
      WHERE s.workspace_id = $1 ORDER BY s.revoked_at NULLS FIRST, s.created_at DESC`,
    [ctx.workspace.id],
  );
}

export async function listShareAccess(tx: Tx, ctx: WsCtx, linkId: string) {
  assertCan(ctx, "share.manage");
  return tx.q<{ accessed_at: Date; outcome: string; ip_hash: string | null; user_agent: string | null }>(
    `SELECT accessed_at, outcome, ip_hash, user_agent FROM share_link_access
      WHERE share_link_id = $1 AND workspace_id = $2 ORDER BY accessed_at DESC LIMIT 100`,
    [linkId, ctx.workspace.id],
  );
}

export async function createShareLink(
  tx: Tx,
  ctx: WsCtx,
  input: {
    title: string;
    clientId?: string | null;
    projectId?: string | null;
    dateFrom: string;
    dateTo: string;
    showMembers: boolean;
    showDescriptions: boolean;
    showAmounts: boolean;
    password?: string | null;
    expiresInDays?: number | null;
  },
) {
  assertCan(ctx, "share.manage");
  if (!input.clientId && !input.projectId) throw new UserError("Choose a client or a project to share.", "clientId");
  if (input.dateTo < input.dateFrom) throw new UserError("The end date must be on or after the start date.", "dateTo");
  if (input.clientId) {
    const c = await tx.one(`SELECT 1 FROM clients WHERE id=$1 AND workspace_id=$2`, [input.clientId, ctx.workspace.id]);
    if (!c) throw new NotFoundError("Client");
  }
  if (input.projectId) {
    const p = await tx.one<{ client_id: string | null }>(`SELECT client_id FROM projects WHERE id=$1 AND workspace_id=$2`, [input.projectId, ctx.workspace.id]);
    if (!p) throw new NotFoundError("Project");
    if (input.clientId && p.client_id !== input.clientId) throw new UserError("That project belongs to a different client.", "projectId");
  }
  const token = randomToken(32);
  const row = await tx.one<{ id: string }>(
    `INSERT INTO share_links (workspace_id, title, token_hash, token_hint, client_id, project_id, date_from, date_to,
                              show_members, show_descriptions, show_amounts, password_hash, expires_at, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8::date,$9,$10,$11,$12,
             CASE WHEN $13::int IS NULL THEN NULL ELSE now() + make_interval(days => $13::int) END, $14)
     RETURNING id`,
    [
      ctx.workspace.id,
      input.title,
      sha256(token),
      token.slice(-4),
      input.clientId ?? null,
      input.projectId ?? null,
      input.dateFrom,
      input.dateTo,
      input.showMembers,
      input.showDescriptions,
      input.showAmounts,
      input.password ? await hashPassword(input.password) : null,
      input.expiresInDays ?? null,
      ctx.userId,
    ],
  );
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "share.created", targetType: "share_link", targetId: row!.id });
  return { id: row!.id, token };
}

export async function revokeShareLink(tx: Tx, ctx: WsCtx, id: string) {
  assertCan(ctx, "share.manage");
  const r = await tx.q(`UPDATE share_links SET revoked_at = coalesce(revoked_at, now()) WHERE id=$1 AND workspace_id=$2 RETURNING id`, [id, ctx.workspace.id]);
  if (!r.length) throw new NotFoundError("Share link");
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "share.revoked", targetType: "share_link", targetId: id });
}

/* ------------------------------------------------------------------------- */
/* Public view (system context, scoped strictly by the link's own fields)     */
/* ------------------------------------------------------------------------- */

type LinkRecord = {
  id: string;
  workspace_id: string;
  workspace_name: string;
  timezone: string;
  currency: string;
  title: string;
  client_id: string | null;
  client_name: string | null;
  project_id: string | null;
  project_name: string | null;
  project_description: string | null;
  date_from: string;
  date_to: string;
  show_members: boolean;
  show_descriptions: boolean;
  show_amounts: boolean;
  password_hash: string | null;
  expires_at: Date | null;
  revoked_at: Date | null;
};

export type PublicReportState =
  | { status: "not_found" }
  | { status: "revoked" | "expired"; title: string }
  | { status: "password"; title: string; workspaceName: string; failed?: boolean }
  | { status: "ok"; report: PublicReport };

export type PublicReport = {
  title: string;
  workspaceName: string;
  clientName: string | null;
  projectName: string | null;
  projectDescription: string | null;
  dateFrom: string;
  dateTo: string;
  currency: string;
  showMembers: boolean;
  showDescriptions: boolean;
  showAmounts: boolean;
  totals: { seconds: number; billable_seconds: number; amount_cents: number };
  byDay: { day: string; seconds: number; billable_seconds: number }[];
  byWeek: { week: string; seconds: number; billable_seconds: number }[];
  byProject: { name: string; description: string | null; seconds: number; billable_seconds: number }[];
  byMember: { name: string; seconds: number }[];
  entries: { day: string; member: string | null; project: string | null; description: string | null; seconds: number; billable: boolean }[];
};

/** Must be called inside withSystem. */
export async function openPublicReport(
  tx: Tx,
  token: string,
  opts: { password?: string; unlocked?: boolean; ipHash: string; userAgent: string },
): Promise<PublicReportState> {
  if (!token || token.length > 100) return { status: "not_found" };
  const link = await tx.one<LinkRecord>(
    `SELECT s.id, s.workspace_id, w.name AS workspace_name, w.timezone, w.currency, s.title, s.client_id, c.name AS client_name,
            s.project_id, p.name AS project_name, p.description AS project_description,
            to_char(s.date_from,'YYYY-MM-DD') AS date_from, to_char(s.date_to,'YYYY-MM-DD') AS date_to,
            s.show_members, s.show_descriptions, s.show_amounts, s.password_hash, s.expires_at, s.revoked_at
       FROM share_links s JOIN workspaces w ON w.id = s.workspace_id
       LEFT JOIN clients c ON c.id = s.client_id LEFT JOIN projects p ON p.id = s.project_id
      WHERE s.token_hash = $1`,
    [sha256(token)],
  );
  if (!link) return { status: "not_found" };
  const log = (outcome: string) =>
    tx.q(`INSERT INTO share_link_access (workspace_id, share_link_id, ip_hash, user_agent, outcome) VALUES ($1,$2,$3,$4,$5)`, [
      link.workspace_id,
      link.id,
      opts.ipHash,
      opts.userAgent.slice(0, 200),
      outcome,
    ]);
  if (link.revoked_at) {
    await log("revoked");
    return { status: "revoked", title: link.title };
  }
  if (link.expires_at && new Date(link.expires_at).getTime() < Date.now()) {
    await log("expired");
    return { status: "expired", title: link.title };
  }
  if (link.password_hash && !opts.unlocked) {
    if (!opts.password) return { status: "password", title: link.title, workspaceName: link.workspace_name };
    if (!(await verifyPassword(opts.password, link.password_hash))) {
      await log("password_failed");
      return { status: "password", title: link.title, workspaceName: link.workspace_name, failed: true };
    }
  }
  await log("viewed");

  // Every query below is bound to the link's workspace, client/project and dates.
  const base = `FROM time_entries e JOIN workspaces w ON w.id = e.workspace_id
      LEFT JOIN projects p ON p.id = e.project_id JOIN users u ON u.id = e.user_id
     WHERE e.workspace_id = $1 AND e.deleted_at IS NULL AND e.ended_at IS NOT NULL
       AND ($2::uuid IS NULL OR p.client_id = $2) AND ($3::uuid IS NULL OR e.project_id = $3)
       AND (e.started_at AT TIME ZONE w.timezone)::date BETWEEN $4::date AND $5::date`;
  const params = [link.workspace_id, link.client_id, link.project_id, link.date_from, link.date_to];
  const d = DURATION_SQL("e");

  const totals = await tx.one<PublicReport["totals"]>(
    `SELECT coalesce(sum(${d}),0)::float8 AS seconds, coalesce(sum(${d}) FILTER (WHERE e.billable),0)::float8 AS billable_seconds,
            coalesce(sum(${d}/3600.0*coalesce(e.rate_cents,0)) FILTER (WHERE e.billable),0)::float8 AS amount_cents ${base}`,
    params,
  );
  const byDay = await tx.q<PublicReport["byDay"][number]>(
    `SELECT to_char((e.started_at AT TIME ZONE w.timezone)::date,'YYYY-MM-DD') AS day, sum(${d})::float8 AS seconds,
            coalesce(sum(${d}) FILTER (WHERE e.billable),0)::float8 AS billable_seconds ${base} GROUP BY 1 ORDER BY 1`,
    params,
  );
  const byWeek = await tx.q<PublicReport["byWeek"][number]>(
    `SELECT to_char((e.started_at AT TIME ZONE w.timezone)::date - ((extract(dow FROM (e.started_at AT TIME ZONE w.timezone))::int - w.week_start + 7) % 7),'YYYY-MM-DD') AS week,
            sum(${d})::float8 AS seconds, coalesce(sum(${d}) FILTER (WHERE e.billable),0)::float8 AS billable_seconds ${base} GROUP BY 1 ORDER BY 1`,
    params,
  );
  const byProject = await tx.q<PublicReport["byProject"][number]>(
    `SELECT coalesce(p.name,'No project') AS name, max(p.description) AS description, sum(${d})::float8 AS seconds,
            coalesce(sum(${d}) FILTER (WHERE e.billable),0)::float8 AS billable_seconds ${base} GROUP BY 1 ORDER BY 3 DESC`,
    params,
  );
  const byMember = link.show_members
    ? await tx.q<PublicReport["byMember"][number]>(`SELECT u.name, sum(${d})::float8 AS seconds ${base} GROUP BY 1 ORDER BY 2 DESC`, params)
    : [];
  const entries = await tx.q<PublicReport["entries"][number]>(
    `SELECT to_char((e.started_at AT TIME ZONE w.timezone)::date,'YYYY-MM-DD') AS day,
            ${link.show_members ? "u.name" : "NULL"} AS member, p.name AS project,
            ${link.show_descriptions ? "nullif(e.description,'')" : "NULL"} AS description,
            ${d}::float8 AS seconds, e.billable ${base} ORDER BY e.started_at LIMIT 2000`,
    params,
  );
  if (!link.show_amounts) totals!.amount_cents = 0;
  return {
    status: "ok",
    report: {
      title: link.title,
      workspaceName: link.workspace_name,
      clientName: link.client_name,
      projectName: link.project_name,
      projectDescription: link.show_descriptions ? link.project_description : null,
      dateFrom: link.date_from,
      dateTo: link.date_to,
      currency: link.currency,
      showMembers: link.show_members,
      showDescriptions: link.show_descriptions,
      showAmounts: link.show_amounts,
      totals: totals!,
      byDay,
      byWeek,
      byProject: byProject.map((p) => ({ ...p, description: link.show_descriptions ? p.description : null })),
      byMember,
      entries,
    },
  };
}
