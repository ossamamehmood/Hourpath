import "server-only";
import type { Tx } from "../db";
import { hashPassword, randomToken, sha256, verifyPassword } from "../crypto";
import { NotFoundError, UserError } from "../errors";
import { open as unseal, seal } from "../vault";
import { assertCan, DURATION_SQL, ENTRY_AMOUNT_SQL, type WsCtx } from "./workspace";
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
  all_time: boolean;
  /** False for links made before links could be copied again. */
  can_copy: boolean;
  show_members: boolean;
  show_descriptions: boolean;
  show_amounts: boolean;
  show_screenshots: boolean;
  show_activity: boolean;
  show_apps: boolean;
  has_password: boolean;
  expires_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
  created_by_name: string;
  /** Unique visitors. */
  views: number;
  /** Every time the page was opened. */
  opens: number;
  last_viewed_at: Date | null;
};

/**
 * The dates a link covers. An all-time link starts at the beginning and ends
 * today (in the workspace's time zone), so it grows as new time is tracked.
 */
const LINK_DATES = `CASE WHEN s.all_time THEN '2000-01-01' ELSE to_char(s.date_from,'YYYY-MM-DD') END AS date_from,
            CASE WHEN s.all_time THEN to_char((now() AT TIME ZONE w.timezone)::date,'YYYY-MM-DD') ELSE to_char(s.date_to,'YYYY-MM-DD') END AS date_to,
            s.all_time`;

export async function listShareLinks(tx: Tx, ctx: WsCtx) {
  assertCan(ctx, "share.manage");
  return tx.q<ShareLinkRow>(
    `SELECT s.id, s.title, s.token_hint, s.client_id, c.name AS client_name, s.project_id, p.name AS project_name,
            ${LINK_DATES}, (s.token_sealed IS NOT NULL) AS can_copy,
            s.show_members, s.show_descriptions, s.show_amounts, s.show_screenshots, s.show_activity, s.show_apps,
            (s.password_hash IS NOT NULL) AS has_password,
            s.expires_at, s.revoked_at, s.created_at, u.name AS created_by_name,
            -- Unique visitors: one per browser and network (hashed), however often they reload.
            (SELECT count(DISTINCT coalesce(a.ip_hash, '') || '|' || coalesce(a.user_agent, ''))::int
               FROM share_link_access a WHERE a.share_link_id = s.id AND a.outcome = 'viewed') AS views,
            (SELECT count(*)::int FROM share_link_access a WHERE a.share_link_id = s.id AND a.outcome = 'viewed') AS opens,
            (SELECT max(accessed_at) FROM share_link_access a WHERE a.share_link_id = s.id AND a.outcome = 'viewed') AS last_viewed_at
       FROM share_links s JOIN workspaces w ON w.id = s.workspace_id
       LEFT JOIN clients c ON c.id = s.client_id LEFT JOIN projects p ON p.id = s.project_id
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
    /** Every day with tracked time, up to today. dateFrom/dateTo are then ignored. */
    allTime?: boolean;
    showMembers: boolean;
    showDescriptions: boolean;
    showAmounts: boolean;
    showScreenshots?: boolean;
    showActivity?: boolean;
    showApps?: boolean;
    password?: string | null;
    expiresInDays?: number | null;
  },
) {
  assertCan(ctx, "share.manage");
  if (!input.clientId && !input.projectId) throw new UserError("Choose a client or a project to share.", "clientId");
  if (!input.allTime && input.dateTo < input.dateFrom) throw new UserError("The end date must be on or after the start date.", "dateTo");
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
  const tokenHash = sha256(token);
  const today = new Date().toISOString().slice(0, 10);
  const row = await tx.one<{ id: string }>(
    `INSERT INTO share_links (workspace_id, title, token_hash, token_hint, client_id, project_id, date_from, date_to,
                              show_members, show_descriptions, show_amounts, password_hash, expires_at, created_by,
                              show_screenshots, show_activity, show_apps, all_time, token_sealed)
     VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8::date,$9,$10,$11,$12,
             CASE WHEN $13::int IS NULL THEN NULL ELSE now() + make_interval(days => $13::int) END, $14, $15, $16, $17, $18, $19)
     RETURNING id`,
    [
      ctx.workspace.id,
      input.title,
      tokenHash,
      token.slice(-4),
      input.clientId ?? null,
      input.projectId ?? null,
      input.allTime ? today : input.dateFrom,
      input.allTime ? today : input.dateTo,
      input.showMembers,
      input.showDescriptions,
      input.showAmounts,
      input.password ? await hashPassword(input.password) : null,
      input.expiresInDays ?? null,
      ctx.userId,
      Boolean(input.showScreenshots),
      Boolean(input.showActivity),
      Boolean(input.showApps),
      Boolean(input.allTime),
      sealToken(ctx.workspace.id, tokenHash, token),
    ],
  );
  await audit(tx, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: "share.created",
    targetType: "share_link",
    targetId: row!.id,
    metadata: { screenshots: Boolean(input.showScreenshots), activity: Boolean(input.showActivity), apps: Boolean(input.showApps) },
  });
  return { id: row!.id, token };
}

const tokenAad = (workspaceId: string, tokenHash: string) => `share:${workspaceId}:${tokenHash}`;

function sealToken(workspaceId: string, tokenHash: string, token: string) {
  return seal(Buffer.from(token, "utf8"), tokenAad(workspaceId, tokenHash));
}

/**
 * The link's token again, for "Copy link". Only for people who manage links,
 * only for live links made since links could be copied again.
 */
export async function revealShareToken(tx: Tx, ctx: WsCtx, id: string) {
  assertCan(ctx, "share.manage");
  const row = await tx.one<{ token_hash: string; token_sealed: Buffer | Uint8Array | null; revoked_at: Date | null; expires_at: Date | null }>(
    `SELECT token_hash, token_sealed, revoked_at, expires_at FROM share_links WHERE id = $1 AND workspace_id = $2`,
    [id, ctx.workspace.id],
  );
  if (!row) throw new NotFoundError("Link");
  if (row.revoked_at) throw new UserError("This link was revoked. Make a new one.");
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) throw new UserError("This link has expired. Make a new one.");
  if (!row.token_sealed) throw new UserError("Links made before December 3, 2026 can't be shown again. Revoke it and make a new one.");
  const token = unseal(row.token_sealed, tokenAad(ctx.workspace.id, row.token_hash)).toString("utf8");
  if (sha256(token) !== row.token_hash) throw new UserError("Couldn't read this link. Make a new one.");
  return token;
}

/** Change what an existing link shows. The address, client, dates and password stay the same. */
export async function updateShareLinkVisibility(
  tx: Tx,
  ctx: WsCtx,
  id: string,
  input: {
    showMembers: boolean;
    showDescriptions: boolean;
    showAmounts: boolean;
    showScreenshots: boolean;
    showActivity: boolean;
    showApps: boolean;
    /** Leave out to keep the current expiry; null for never; a number of days from now. Also revives an expired link. */
    expiresInDays?: number | null;
  },
) {
  assertCan(ctx, "share.manage");
  const keep = input.expiresInDays === undefined;
  const r = await tx.q(
    `UPDATE share_links SET show_members=$3, show_descriptions=$4, show_amounts=$5, show_screenshots=$6, show_activity=$7, show_apps=$8,
            expires_at = CASE WHEN $9::boolean THEN expires_at
                              WHEN $10::int IS NULL THEN NULL
                              ELSE now() + make_interval(days => $10::int) END
      WHERE id=$1 AND workspace_id=$2 AND revoked_at IS NULL RETURNING id`,
    [id, ctx.workspace.id, input.showMembers, input.showDescriptions, input.showAmounts, input.showScreenshots, input.showActivity, input.showApps, keep, keep ? null : input.expiresInDays],
  );
  if (!r.length) throw new NotFoundError("Share link");
  await audit(tx, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: "share.updated",
    targetType: "share_link",
    targetId: id,
    metadata: { ...input },
  });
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
  all_time: boolean;
  show_members: boolean;
  show_descriptions: boolean;
  show_amounts: boolean;
  show_screenshots: boolean;
  show_activity: boolean;
  show_apps: boolean;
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
  /** "All time": dateFrom is the first day with tracked time, dateTo is today. */
  allTime: boolean;
  currency: string;
  showMembers: boolean;
  showDescriptions: boolean;
  showAmounts: boolean;
  timeZone: string;
  showScreenshots: boolean;
  showActivity: boolean;
  showApps: boolean;
  totals: { seconds: number; billable_seconds: number; amount_cents: number };
  byMonth: { month: string; seconds: number; billable_seconds: number }[];
  /** Average activity % (desktop app), overall and per day. null when not shared or no data. */
  activityPct: number | null;
  activityByDay: Record<string, number>;
  apps: { name: string; seconds: number; pct: number }[];
  screenshots: { id: string; day: string; capturedAt: string; member: string | null; project: string | null }[];
  byDay: { day: string; seconds: number; billable_seconds: number }[];
  byWeek: { week: string; seconds: number; billable_seconds: number }[];
  byProject: { name: string; description: string | null; seconds: number; billable_seconds: number }[];
  byMember: { name: string; seconds: number }[];
  entries: { day: string; member: string | null; project: string | null; description: string | null; seconds: number; billable: boolean }[];
  /** The chosen day in detail (day view), or null. */
  day: PublicDay | null;
};

export type PublicSlot = {
  slotStart: string;
  member: string | null;
  project: string | null;
  projectColor: string | null;
  trackedSeconds: number;
  activityPct: number | null;
  keyboard: number | null;
  mouse: number | null;
  topApp: string | null;
  apps: { name: string; seconds: number }[];
  screenshots: { id: string; screen: number }[];
};

export type PublicDay = {
  day: string;
  seconds: number;
  billableSeconds: number;
  activityPct: number | null;
  screenshotCount: number;
  apps: { name: string; seconds: number; pct: number }[];
  slots: PublicSlot[];
  entries: { member: string | null; project: string | null; description: string | null; start: string; end: string; seconds: number; billable: boolean }[];
};

/** The rows a link may show: its workspace, client or project, and dates. Finished entries only. */
const scopeWhere = `e.workspace_id = $1 AND e.deleted_at IS NULL AND e.ended_at IS NOT NULL
       AND ($2::uuid IS NULL OR p.client_id = $2) AND ($3::uuid IS NULL OR e.project_id = $3)
       AND (e.started_at AT TIME ZONE w.timezone)::date BETWEEN $4::date AND $5::date`;

function linkScope(link: Pick<LinkRecord, "workspace_id" | "client_id" | "project_id" | "date_from" | "date_to">) {
  return {
    base: `FROM time_entries e JOIN workspaces w ON w.id = e.workspace_id
      LEFT JOIN projects p ON p.id = e.project_id JOIN users u ON u.id = e.user_id
     WHERE ${scopeWhere}`,
    params: [link.workspace_id, link.client_id, link.project_id, link.date_from, link.date_to] as unknown[],
  };
}

/**
 * One screenshot through a share link. Returns null unless the link is live,
 * unlocked (when it has a password), shares screenshots, and the screenshot
 * belongs to one of the link's own entries. Must be called inside withSystem.
 */
export async function readSharedScreenshot(tx: Tx, token: string, unlocked: boolean, id: string, variant: "full" | "thumb") {
  if (!token || token.length > 100) return null;
  const link = await tx.one<LinkRecord>(
    `SELECT s.id, s.workspace_id, w.timezone, s.client_id, s.project_id,
            ${LINK_DATES},
            s.show_screenshots, s.password_hash, s.expires_at, s.revoked_at
       FROM share_links s JOIN workspaces w ON w.id = s.workspace_id WHERE s.token_hash = $1`,
    [sha256(token)],
  );
  if (!link || link.revoked_at || !link.show_screenshots) return null;
  if (link.expires_at && new Date(link.expires_at).getTime() < Date.now()) return null;
  if (link.password_hash && !unlocked) return null;
  const { params } = linkScope(link);
  const shot = await tx.one<{ mime: string; data: Buffer | Uint8Array; thumb: Buffer | Uint8Array | null }>(
    `SELECT s.mime, s.data, ${variant === "thumb" ? "s.thumb" : "NULL::bytea AS thumb"}
       FROM screenshots s JOIN time_entries e ON e.id = s.time_entry_id
       JOIN workspaces w ON w.id = e.workspace_id LEFT JOIN projects p ON p.id = e.project_id
      WHERE ${scopeWhere} AND s.workspace_id = $1 AND s.id = $6`,
    [...params, id],
  );
  if (!shot) return null;
  if (variant === "thumb" && shot.thumb) return { mime: "image/webp", body: unseal(shot.thumb, `${link.workspace_id}:${id}:thumb`) };
  return { mime: shot.mime, body: unseal(shot.data, `${link.workspace_id}:${id}`) };
}

/**
 * One day of a shared report, in 10-minute slots like the Timeline. Every row
 * comes from the link's own entries (same scope as the rest of the report);
 * screenshots must belong to those entries, and activity and apps are only
 * included when the link shares them.
 */
async function publicDay(tx: Tx, link: LinkRecord, day: string): Promise<PublicDay> {
  const { base, params } = linkScope(link);
  const p = [...params, day];
  const onDay = `AND (e.started_at AT TIME ZONE w.timezone)::date = $6::date`;
  const d = DURATION_SQL("e");
  const members = link.show_members;

  const entries = await tx.q<{ member: string | null; project: string | null; description: string | null; start: Date; end: Date; seconds: number; billable: boolean }>(
    `SELECT ${members ? "u.name" : "NULL"} AS member, p.name AS project,
            ${link.show_descriptions ? "nullif(e.description,'')" : "NULL"} AS description,
            e.started_at AS start, e.ended_at AS end, ${d}::float8 AS seconds, e.billable
       ${base} ${onDay} ORDER BY e.started_at LIMIT 500`,
    p,
  );

  // Slots: each entry cut into the 10-minute blocks it overlaps, per person.
  const slots = await tx.q<{ slot_start: Date; user_id: string; member: string | null; project: string | null; color: string | null; tracked: number }>(
    `WITH es AS (SELECT e.id, e.user_id, e.started_at, e.ended_at, u.name AS uname, p.name AS pname, p.color ${base} ${onDay})
     SELECT g AS slot_start, es.user_id, ${members ? "max(es.uname)" : "NULL"} AS member,
            (array_agg(es.pname ORDER BY es.started_at DESC))[1] AS project,
            (array_agg(es.color ORDER BY es.started_at DESC))[1] AS color,
            least(600, sum(extract(epoch FROM least(es.ended_at, g + interval '10 minutes') - greatest(es.started_at, g))))::int AS tracked
       FROM es, generate_series(to_timestamp(floor(extract(epoch FROM es.started_at) / 600) * 600), es.ended_at - interval '1 second', interval '10 minutes') g
      GROUP BY g, es.user_id ORDER BY g, es.user_id LIMIT 1000`,
    p,
  );
  const key = (u: string, t: Date | string) => `${u}|${new Date(t).getTime()}`;

  const shots = new Map<string, { id: string; screen: number }[]>();
  let screenshotCount = 0;
  if (link.show_screenshots) {
    const rows = await tx.q<{ id: string; user_id: string; slot_start: Date; screen_index: number }>(
      `SELECT s.id, s.user_id, coalesce(s.slot_start, to_timestamp(floor(extract(epoch FROM s.captured_at) / 600) * 600)) AS slot_start, s.screen_index
         FROM screenshots s JOIN time_entries e ON e.id = s.time_entry_id
         JOIN workspaces w ON w.id = e.workspace_id LEFT JOIN projects p ON p.id = e.project_id
        WHERE ${scopeWhere} AND s.workspace_id = $1 ${onDay}
        ORDER BY s.captured_at, s.screen_index LIMIT 2000`,
      p,
    );
    screenshotCount = rows.length;
    for (const r of rows) {
      const k = key(r.user_id, r.slot_start);
      shots.set(k, [...(shots.get(k) ?? []), { id: r.id, screen: r.screen_index ?? 0 }]);
    }
  }

  const slotKeys = slots.map((s) => [s.user_id, new Date(s.slot_start).toISOString()]);
  const users = slotKeys.map((k) => k[0]);
  const starts = slotKeys.map((k) => k[1]);
  const activity = new Map<string, { pct: number; keys: number; mouse: number }>();
  if (link.show_activity && slots.length) {
    const rows = await tx.q<{ user_id: string; slot_start: Date; activity_pct: number; keyboard_events: number; mouse_events: number }>(
      `SELECT a.user_id, a.slot_start, a.activity_pct, a.keyboard_events, a.mouse_events FROM activity_slots a
         JOIN unnest($2::uuid[], $3::timestamptz[]) AS k(user_id, slot_start) ON k.user_id = a.user_id AND k.slot_start = a.slot_start
        WHERE a.workspace_id = $1 AND a.activity_pct IS NOT NULL`,
      [link.workspace_id, users, starts],
    );
    for (const r of rows) activity.set(key(r.user_id, r.slot_start), { pct: r.activity_pct, keys: r.keyboard_events, mouse: r.mouse_events });
  }
  const topApp = new Map<string, string>();
  const slotApps = new Map<string, { name: string; seconds: number }[]>();
  let apps: PublicDay["apps"] = [];
  if (link.show_apps && slots.length) {
    const rows = await tx.q<{ user_id: string; slot_start: Date; app_name: string; seconds: number }>(
      `SELECT x.user_id, x.slot_start, x.app_name, sum(x.seconds)::int AS seconds FROM app_usage x
         JOIN unnest($2::uuid[], $3::timestamptz[]) AS k(user_id, slot_start) ON k.user_id = x.user_id AND k.slot_start = x.slot_start
        WHERE x.workspace_id = $1 GROUP BY 1, 2, 3`,
      [link.workspace_id, users, starts],
    );
    const best = new Map<string, number>();
    const total = new Map<string, number>();
    for (const r of rows) {
      const k = key(r.user_id, r.slot_start);
      slotApps.set(k, [...(slotApps.get(k) ?? []), { name: r.app_name, seconds: r.seconds }]);
      if ((best.get(k) ?? -1) < r.seconds) {
        best.set(k, r.seconds);
        topApp.set(k, r.app_name);
      }
      total.set(r.app_name, (total.get(r.app_name) ?? 0) + r.seconds);
    }
    const sum = [...total.values()].reduce((a, b) => a + b, 0);
    apps = [...total.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([name, seconds]) => ({ name, seconds, pct: sum ? Math.round((seconds / sum) * 1000) / 10 : 0 }));
  }

  const out: PublicSlot[] = slots.map((s) => {
    const k = key(s.user_id, s.slot_start);
    return {
      slotStart: new Date(s.slot_start).toISOString(),
      member: s.member,
      project: s.project,
      projectColor: s.color,
      trackedSeconds: s.tracked,
      activityPct: activity.get(k)?.pct ?? null,
      keyboard: activity.get(k)?.keys ?? null,
      mouse: activity.get(k)?.mouse ?? null,
      topApp: topApp.get(k) ?? null,
      apps: (slotApps.get(k) ?? []).sort((x, y) => y.seconds - x.seconds),
      screenshots: shots.get(k) ?? [],
    };
  });
  const withAct = out.filter((x) => x.activityPct !== null);
  const seconds = entries.reduce((n, e) => n + e.seconds, 0);
  return {
    day,
    seconds,
    billableSeconds: entries.filter((e) => e.billable).reduce((n, e) => n + e.seconds, 0),
    // Plain average of the blocks, the same rule as the per-day figures in the strip.
    activityPct: withAct.length ? Math.round(withAct.reduce((n, x) => n + (x.activityPct ?? 0), 0) / withAct.length) : null,
    screenshotCount,
    apps,
    slots: out,
    entries: entries.map((e) => ({ ...e, start: new Date(e.start).toISOString(), end: new Date(e.end).toISOString() })),
  };
}

/** Link-preview fetchers, crawlers and scripts, by user agent. */
const AUTOMATED_UA =
  /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|facebot|whatsapp|slack|discord|telegram|twitterbot|linkedin|skype|embedly|outlook-ios|preview|bingpreview|google-(read-aloud|safety)|python-requests|python-urllib|curl\/|wget\/|go-http-client|okhttp|axios|node-fetch|undici/i;

export function isAutomatedVisitor(userAgent: string) {
  return !userAgent.trim() || AUTOMATED_UA.test(userAgent);
}

/** Must be called inside withSystem. */
export async function openPublicReport(
  tx: Tx,
  token: string,
  opts: { password?: string; unlocked?: boolean; ipHash: string; userAgent: string; day?: string | null },
): Promise<PublicReportState> {
  if (!token || token.length > 100) return { status: "not_found" };
  const link = await tx.one<LinkRecord>(
    `SELECT s.id, s.workspace_id, w.name AS workspace_name, w.timezone, w.currency, s.title, s.client_id, c.name AS client_name,
            s.project_id, p.name AS project_name, p.description AS project_description,
            ${LINK_DATES},
            s.show_members, s.show_descriptions, s.show_amounts, s.show_screenshots, s.show_activity, s.show_apps,
            s.password_hash, s.expires_at, s.revoked_at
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
  // Link previews (WhatsApp, Slack, email scanners) and crawlers fetch the
  // page too. They aren't people, so they don't count as visitors.
  if (!isAutomatedVisitor(opts.userAgent)) await log("viewed");

  // Every query below is bound to the link's workspace, client/project and dates.
  const { base, params } = linkScope(link);
  const d = DURATION_SQL("e");

  const totals = await tx.one<PublicReport["totals"]>(
    `SELECT coalesce(sum(${d}),0)::float8 AS seconds, coalesce(sum(${d}) FILTER (WHERE e.billable),0)::float8 AS billable_seconds,
            coalesce(sum(${ENTRY_AMOUNT_SQL("e", "p")}),0)::float8 AS amount_cents ${base}`,
    params,
  );
  // Fixed-price projects in this report count once, at their price.
  const fixed = await tx.one<{ cents: number }>(
    `SELECT coalesce(sum(fixed_price_cents), 0)::float8 AS cents FROM projects
      WHERE billing_type = 'fixed' AND id IN (SELECT DISTINCT e.project_id ${base} AND e.billable)`,
    params,
  );
  totals!.amount_cents += fixed?.cents ?? 0;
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
  // The newest 2,000 entries, oldest first (an all-time link can hold years).
  const entries = await tx.q<PublicReport["entries"][number]>(
    `SELECT day, member, project, description, seconds, billable FROM (
       SELECT e.started_at, to_char((e.started_at AT TIME ZONE w.timezone)::date,'YYYY-MM-DD') AS day,
              ${link.show_members ? "u.name" : "NULL"} AS member, p.name AS project,
              ${link.show_descriptions ? "nullif(e.description,'')" : "NULL"} AS description,
              ${d}::float8 AS seconds, e.billable ${base} ORDER BY e.started_at DESC LIMIT 2000
     ) newest ORDER BY started_at`,
    params,
  );
  const byMonth = await tx.q<PublicReport["byMonth"][number]>(
    `SELECT to_char(date_trunc('month', (e.started_at AT TIME ZONE w.timezone)),'YYYY-MM') AS month,
            sum(${d})::float8 AS seconds, coalesce(sum(${d}) FILTER (WHERE e.billable),0)::float8 AS billable_seconds ${base} GROUP BY 1 ORDER BY 1`,
    params,
  );

  // Activity and apps: only slots that overlap the link's own entries.
  const inScope = (alias: string) => `EXISTS (SELECT 1 ${base} AND e.user_id = ${alias}.user_id
      AND ${alias}.slot_start < e.ended_at AND ${alias}.slot_start + interval '10 minutes' > e.started_at)`;
  let activityPct: number | null = null;
  const activityByDay: Record<string, number> = {};
  if (link.show_activity) {
    const rows = await tx.q<{ day: string; pct: number }>(
      `SELECT to_char((a.slot_start AT TIME ZONE $6)::date,'YYYY-MM-DD') AS day, round(avg(a.activity_pct))::int AS pct
         FROM activity_slots a WHERE a.workspace_id = $1 AND a.activity_pct IS NOT NULL AND ${inScope("a")}
        GROUP BY 1 ORDER BY 1`,
      [...params, link.timezone],
    );
    for (const r of rows) activityByDay[r.day] = r.pct;
    const all = await tx.one<{ pct: number | null }>(
      `SELECT round(avg(a.activity_pct))::int AS pct FROM activity_slots a
        WHERE a.workspace_id = $1 AND a.activity_pct IS NOT NULL AND ${inScope("a")}`,
      params,
    );
    activityPct = all?.pct ?? null;
  }
  let apps: PublicReport["apps"] = [];
  if (link.show_apps) {
    const rows = await tx.q<{ name: string; seconds: number }>(
      `SELECT x.app_name AS name, sum(x.seconds)::int AS seconds FROM app_usage x
        WHERE x.workspace_id = $1 AND ${inScope("x")} GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
      params,
    );
    const total = rows.reduce((n, r) => n + r.seconds, 0);
    apps = rows.map((r) => ({ ...r, pct: total ? Math.round((r.seconds / total) * 1000) / 10 : 0 }));
  }
  const screenshots = link.show_screenshots
    ? await tx.q<{ id: string; day: string; captured_at: Date; member: string | null; project: string | null }>(
        `SELECT s.id, to_char((s.captured_at AT TIME ZONE w.timezone)::date,'YYYY-MM-DD') AS day, s.captured_at,
                ${link.show_members ? "u.name" : "NULL"} AS member, p.name AS project
           FROM screenshots s JOIN time_entries e ON e.id = s.time_entry_id
           JOIN workspaces w ON w.id = e.workspace_id LEFT JOIN projects p ON p.id = e.project_id JOIN users u ON u.id = e.user_id
          WHERE ${scopeWhere} AND s.workspace_id = $1
          ORDER BY s.captured_at DESC LIMIT 300`,
        params,
      )
    : [];

  if (!link.show_amounts) totals!.amount_cents = 0;
  // Day view: the requested day if it has time, otherwise the latest day that does.
  const days = byDay.map((x) => x.day);
  const chosen = opts.day && days.includes(opts.day) ? opts.day : days.at(-1);
  const day = opts.day !== undefined && chosen ? await publicDay(tx, link, chosen) : null;
  return {
    status: "ok",
    report: {
      title: link.title,
      workspaceName: link.workspace_name,
      clientName: link.client_name,
      projectName: link.project_name,
      projectDescription: link.show_descriptions ? link.project_description : null,
      dateFrom: link.all_time ? (byDay[0]?.day ?? link.date_to) : link.date_from,
      dateTo: link.date_to,
      allTime: link.all_time,
      currency: link.currency,
      showMembers: link.show_members,
      showDescriptions: link.show_descriptions,
      showAmounts: link.show_amounts,
      timeZone: link.timezone,
      showScreenshots: link.show_screenshots,
      showActivity: link.show_activity,
      showApps: link.show_apps,
      totals: totals!,
      byMonth,
      activityPct,
      activityByDay,
      apps,
      screenshots: screenshots.map((x) => ({ id: x.id, day: x.day, capturedAt: new Date(x.captured_at).toISOString(), member: x.member, project: x.project })),
      byDay,
      byWeek,
      byProject: byProject.map((p) => ({ ...p, description: link.show_descriptions ? p.description : null })),
      byMember,
      entries,
      day,
    },
  };
}
