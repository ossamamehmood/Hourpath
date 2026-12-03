import "server-only";
import { randomUUID } from "node:crypto";
import type { Tx } from "../db";
import { ForbiddenError, UserError } from "../errors";
import { can } from "@/lib/roles";
import { audit } from "./audit";
import { assertWeekOpen } from "./time";
import { assertCan, type WsCtx } from "./workspace";

/**
 * Time is reviewed in 10-minute slots, the way Hubstaff and Time Doctor show
 * it: each slot has its tracked seconds, an activity % (desktop app), the
 * apps used and up to one screenshot per screen.
 *
 * Slots are derived from time entries; they aren't stored. Activity, app
 * usage and screenshots are stored per slot_start (a multiple of 600 s).
 */
export const SLOT_SECONDS = 600;
const SLOT_MS = SLOT_SECONDS * 1000;

export function slotStartOf(d: Date): Date {
  return new Date(Math.floor(d.getTime() / SLOT_MS) * SLOT_MS);
}

/** Start and end of a calendar day (YYYY-MM-DD) in a time zone, as instants. */
export async function dayBounds(tx: Tx, isoDate: string, timeZone: string) {
  const row = await tx.one<{ from: Date; to: Date }>(
    `SELECT ($1::date)::timestamp AT TIME ZONE $2 AS "from", ($1::date + 1)::timestamp AT TIME ZONE $2 AS "to"`,
    [isoDate, timeZone],
  );
  return { from: new Date(row!.from), to: new Date(row!.to) };
}

export type SlotView = {
  slotStart: string;
  trackedSeconds: number;
  running: boolean;
  projectName: string | null;
  projectColor: string | null;
  description: string;
  activityPct: number | null;
  keyboard: number | null;
  mouse: number | null;
  topApp: string | null;
  /** Every app used in this block, most time first. */
  apps: { name: string; seconds: number }[];
  screenshots: { id: string; screen: number; width: number; height: number }[];
};

export type DayView = {
  slots: SlotView[];
  trackedSeconds: number;
  /** Activity % weighted by tracked seconds, across slots that have activity. */
  activityPct: number | null;
  apps: { name: string; seconds: number; pct: number }[];
  canDelete: boolean;
};

function canDeleteSlots(ctx: WsCtx, userId: string) {
  if (can(ctx.role, "time.edit_all")) return true;
  return userId === ctx.userId && ctx.workspace.allow_slot_delete;
}

/** The 10-minute slots for one person between from and to (usually a day). */
export async function listSlots(tx: Tx, ctx: WsCtx, opts: { userId: string; from: Date; to: Date }): Promise<DayView> {
  // Client viewers see anyone's slots, but only the time on their client's projects.
  const client = ctx.role === "client_viewer" ? ctx.clientId : null;
  if (ctx.role === "client_viewer" && !client) throw new ForbiddenError();
  if (opts.userId !== ctx.userId && !client) assertCan(ctx, "time.view_all");
  if (opts.to.getTime() - opts.from.getTime() > 8 * 86_400_000) throw new UserError("Pick a shorter range.");
  const ws = ctx.workspace.id;
  // What a client sees beyond hours is up to the workspace.
  const details = !client || ctx.workspace.client_portal_details;

  // Seconds each entry contributes to each slot it overlaps.
  const pieces = await tx.q<{
    slot_start: Date;
    seconds: number;
    running: boolean;
    project_name: string | null;
    project_color: string | null;
    description: string;
  }>(
    `WITH e AS (
       SELECT e.id, greatest(e.started_at, $3::timestamptz) AS s,
              least(coalesce(e.ended_at, now()), $4::timestamptz) AS t,
              e.ended_at IS NULL AS running, p.name AS project_name, p.color AS project_color, e.description
         FROM time_entries e LEFT JOIN projects p ON p.id = e.project_id
        WHERE e.workspace_id = $1 AND e.user_id = $2 AND e.deleted_at IS NULL
          AND e.started_at < $4 AND coalesce(e.ended_at, now()) > $3
          AND ($5::uuid IS NULL OR p.client_id = $5)
     )
     SELECT g.slot_start,
            extract(epoch FROM least(e.t, g.slot_start + interval '10 minutes') - greatest(e.s, g.slot_start))::int AS seconds,
            e.running, e.project_name, e.project_color, e.description
       FROM e
       CROSS JOIN LATERAL generate_series(
         to_timestamp(floor(extract(epoch FROM e.s) / 600) * 600),
         e.t - interval '1 microsecond',
         interval '10 minutes'
       ) AS g(slot_start)
      WHERE e.t > e.s
      ORDER BY g.slot_start`,
    [ws, opts.userId, opts.from, opts.to, client],
  );

  const none = Promise.resolve([] as never[]);
  const [activity, shots, apps] = await Promise.all([
    !details ? none : tx.q<{ slot_start: Date; activity_pct: number | null; keyboard_events: number; mouse_events: number }>(
      `SELECT slot_start, activity_pct, keyboard_events, mouse_events FROM activity_slots
        WHERE workspace_id = $1 AND user_id = $2 AND slot_start >= $3 AND slot_start < $4`,
      [ws, opts.userId, slotStartOf(opts.from), opts.to],
    ),
    !details ? none : tx.q<{ id: string; slot: Date; screen_index: number; width: number; height: number }>(
      `SELECT id, coalesce(slot_start, to_timestamp(floor(extract(epoch FROM captured_at) / 600) * 600)) AS slot,
              screen_index, width, height
         FROM screenshots
        WHERE workspace_id = $1 AND user_id = $2 AND captured_at >= $3 AND captured_at < $4
          -- A client only sees screens captured while their project's timer ran.
          AND ($5::uuid IS NULL OR EXISTS (
                SELECT 1 FROM time_entries e JOIN projects p ON p.id = e.project_id
                 WHERE e.workspace_id = screenshots.workspace_id AND e.user_id = screenshots.user_id AND e.deleted_at IS NULL
                   AND p.client_id = $5 AND e.started_at <= screenshots.captured_at AND coalesce(e.ended_at, 'infinity'::timestamptz) >= screenshots.captured_at))
        ORDER BY captured_at`,
      [ws, opts.userId, slotStartOf(opts.from), opts.to, client],
    ),
    !details ? none : tx.q<{ slot_start: Date; app_name: string; seconds: number }>(
      `SELECT slot_start, app_name, sum(seconds)::int AS seconds FROM app_usage
        WHERE workspace_id = $1 AND user_id = $2 AND slot_start >= $3 AND slot_start < $4
        GROUP BY slot_start, app_name`,
      [ws, opts.userId, slotStartOf(opts.from), opts.to],
    ),
  ]);

  const key = (d: Date) => new Date(d).toISOString();
  const bySlot = new Map<string, SlotView & { _best: number }>();
  for (const p of pieces) {
    const k = key(p.slot_start);
    const cur = bySlot.get(k);
    if (!cur) {
      bySlot.set(k, {
        slotStart: k,
        trackedSeconds: p.seconds,
        running: p.running,
        projectName: p.project_name,
        projectColor: p.project_color,
        description: p.description,
        activityPct: null,
        keyboard: null,
        mouse: null,
        topApp: null,
        apps: [],
        screenshots: [],
        _best: p.seconds,
      });
    } else {
      cur.trackedSeconds = Math.min(SLOT_SECONDS, cur.trackedSeconds + p.seconds);
      cur.running ||= p.running;
      // The slot is labelled with whichever entry covered most of it.
      if (p.seconds > cur._best) {
        cur._best = p.seconds;
        cur.projectName = p.project_name;
        cur.projectColor = p.project_color;
        cur.description = p.description;
      }
    }
  }
  for (const a of activity) {
    const s = bySlot.get(key(a.slot_start));
    if (s) {
      s.activityPct = a.activity_pct;
      s.keyboard = a.keyboard_events;
      s.mouse = a.mouse_events;
    }
  }
  // Seeing someone's time doesn't by itself allow seeing their screen.
  const seeShots = opts.userId === ctx.userId || can(ctx.role, "screenshots.view_all") || (Boolean(client) && details);
  for (const sh of seeShots ? shots : []) {
    const s = bySlot.get(key(sh.slot));
    if (s) s.screenshots.push({ id: sh.id, screen: sh.screen_index, width: sh.width, height: sh.height });
  }
  const appTotals = new Map<string, number>();
  const slotTop = new Map<string, { name: string; seconds: number }>();
  for (const a of apps) {
    const k = key(a.slot_start);
    if (!bySlot.has(k)) continue;
    appTotals.set(a.app_name, (appTotals.get(a.app_name) ?? 0) + a.seconds);
    bySlot.get(k)!.apps.push({ name: a.app_name, seconds: a.seconds });
    const top = slotTop.get(k);
    if (!top || a.seconds > top.seconds) slotTop.set(k, { name: a.app_name, seconds: a.seconds });
  }
  for (const [k, top] of slotTop) bySlot.get(k)!.topApp = top.name;
  for (const s of bySlot.values()) s.apps.sort((x, y) => y.seconds - x.seconds);

  const slots: SlotView[] = [...bySlot.values()].map((v) => {
    const { _best, ...rest } = v;
    void _best;
    return rest;
  });
  const trackedSeconds = slots.reduce((n, s) => n + s.trackedSeconds, 0);
  const withActivity = slots.filter((s) => s.activityPct !== null);
  const weight = withActivity.reduce((n, s) => n + s.trackedSeconds, 0);
  const activityPct = weight > 0 ? Math.round(withActivity.reduce((n, s) => n + (s.activityPct ?? 0) * s.trackedSeconds, 0) / weight) : null;
  const appSeconds = [...appTotals.values()].reduce((a, b) => a + b, 0);
  const appList = [...appTotals.entries()]
    .map(([name, seconds]) => ({ name, seconds, pct: appSeconds ? Math.round((seconds / appSeconds) * 1000) / 10 : 0 }))
    .sort((a, b) => b.seconds - a.seconds);

  return { slots, trackedSeconds, activityPct, apps: appList, canDelete: canDeleteSlots(ctx, opts.userId) };
}

type EntryRow = {
  id: string;
  started_at: Date;
  ended_at: Date | null;
  pause_started_at: Date | null;
  paused_seconds: number;
};

/**
 * Removes one 10-minute slot of someone's time: trims or splits the entries
 * that overlap it and deletes the slot's screenshots, activity and app usage.
 * Returns the seconds removed. The slot must be over (not still running).
 */
export async function deleteSlot(tx: Tx, ctx: WsCtx, input: { userId: string; slotStart: Date }): Promise<number> {
  const a = slotStartOf(input.slotStart);
  if (a.getTime() !== input.slotStart.getTime()) throw new UserError("That isn't the start of a 10-minute slot.");
  const b = new Date(a.getTime() + SLOT_MS);
  if (input.userId !== ctx.userId) assertCan(ctx, "time.edit_all");
  else if (!canDeleteSlots(ctx, input.userId)) throw new ForbiddenError("Your workspace doesn't allow deleting tracked time.");
  if (b.getTime() > Date.now()) throw new UserError("This slot isn't over yet. You can delete it once it ends.");
  await assertWeekOpen(tx, ctx, input.userId, a);

  const ws = ctx.workspace.id;
  const entries = await tx.q<EntryRow>(
    `SELECT id, started_at, ended_at, pause_started_at, paused_seconds FROM time_entries
      WHERE workspace_id = $1 AND user_id = $2 AND deleted_at IS NULL
        AND started_at < $4 AND coalesce(ended_at, 'infinity'::timestamptz) > $3
      ORDER BY started_at
      FOR UPDATE`,
    [ws, input.userId, a, b],
  );

  const billed = await tx.one(
    `SELECT 1 FROM time_entries WHERE workspace_id = $1 AND user_id = $2 AND deleted_at IS NULL AND invoice_id IS NOT NULL
        AND started_at < $4 AND coalesce(ended_at, 'infinity'::timestamptz) > $3`,
    [ws, input.userId, a, b],
  );
  if (billed) throw new UserError("This slot is on an invoice. Delete the draft or void the invoice to remove it.");

  let removed = 0;
  const secs = (x: Date, y: Date) => Math.max(0, Math.round((y.getTime() - x.getTime()) / 1000));
  for (const e of entries) {
    const s = new Date(e.started_at);
    const end = e.ended_at ? new Date(e.ended_at) : null; // null = still running
    const t = end ?? new Date(8.64e15);
    removed += secs(new Date(Math.max(s.getTime(), a.getTime())), new Date(Math.min(t.getTime(), b.getTime())));

    if (s >= a && t <= b) {
      // Entirely inside the slot.
      await tx.q(`UPDATE time_entries SET deleted_at = now(), updated_at = now() WHERE id = $1`, [e.id]);
    } else if (s < a && t > b) {
      // Spans the slot: keep [s, a) here and copy [b, t) into a new entry.
      const before = secs(s, a);
      const after = end ? secs(b, end) : 0;
      const p1 = end ? Math.round((e.paused_seconds * before) / Math.max(1, before + after)) : 0;
      const p2 = e.paused_seconds - p1;
      await tx.q(
        `UPDATE time_entries SET ended_at = $2, pause_started_at = NULL, paused_seconds = least($3, greatest(0, $4 - 1)), updated_at = now() WHERE id = $1`,
        [e.id, a, end ? p1 : 0, before],
      );
      // The copy keeps a running timer running (and paused, if it was).
      await tx.q(
        `INSERT INTO time_entries (workspace_id, user_id, project_id, task_id, description, billable, rate_cents,
                                   started_at, ended_at, pause_started_at, paused_seconds, source, client_request_id, created_by)
         SELECT workspace_id, user_id, project_id, task_id, description, billable, rate_cents,
                $2, $3, $4, $5, source, $6, created_by
           FROM time_entries WHERE id = $1`,
        [e.id, b, end, end ? null : e.pause_started_at, end ? Math.min(p2, Math.max(0, after - 1)) : e.paused_seconds, randomUUID()],
      );
    } else if (s < a) {
      // Ends inside the slot: cut the tail.
      await tx.q(
        `UPDATE time_entries SET ended_at = $2, pause_started_at = NULL,
                paused_seconds = least(paused_seconds, greatest(0, $3 - 1)), updated_at = now() WHERE id = $1`,
        [e.id, a, secs(s, a)],
      );
    } else {
      // Starts inside the slot: move the start to the slot's end.
      await tx.q(
        `UPDATE time_entries SET started_at = $2,
                paused_seconds = CASE WHEN ended_at IS NULL THEN paused_seconds
                                      ELSE least(paused_seconds, greatest(0, extract(epoch FROM ended_at - $2::timestamptz)::int - 1)) END,
                updated_at = now() WHERE id = $1`,
        [e.id, b],
      );
    }
  }

  const shots = await tx.q(
    `DELETE FROM screenshots WHERE workspace_id = $1 AND user_id = $2
       AND (slot_start = $3 OR (slot_start IS NULL AND captured_at >= $3 AND captured_at < $4))
     RETURNING id`,
    [ws, input.userId, a, b],
  );
  await tx.q(`DELETE FROM activity_slots WHERE workspace_id = $1 AND user_id = $2 AND slot_start = $3`, [ws, input.userId, a]);
  await tx.q(`DELETE FROM app_usage WHERE workspace_id = $1 AND user_id = $2 AND slot_start = $3`, [ws, input.userId, a]);

  await audit(tx, {
    workspaceId: ws,
    actorId: ctx.userId,
    action: "time.slot_deleted",
    targetType: "user",
    targetId: input.userId,
    metadata: { slotStart: a.toISOString(), secondsRemoved: removed, screenshotsDeleted: shots.length },
  });
  return removed;
}
