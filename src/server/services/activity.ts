import "server-only";
import type { Tx } from "../db";
import { UserError } from "../errors";
import { assertCan, type WsCtx } from "./workspace";
import { SLOT_SECONDS } from "./slots";

/**
 * Activity reported by the desktop app, one record per 10-minute slot.
 *
 * Privacy rules, enforced here rather than trusted to the app:
 *  - Only counts are stored (how many key presses and mouse events), never
 *    which keys or where the mouse went.
 *  - Nothing is stored unless the workspace switched it on: activity needs
 *    track_activity, app names need track_apps, window titles also need
 *    track_window_titles (otherwise they're dropped).
 *  - Data is only kept for slots where the person actually had tracked time,
 *    so the app can't log anything while the timer is off. If a slot is
 *    deleted later, its activity goes with it (see deleteSlot).
 *
 * Sending the same slot again replaces it, so the app's offline queue can
 * safely retry.
 */

export const MAX_SLOTS_PER_BATCH = 36; // six hours
const MAX_APPS_PER_SLOT = 20;
const MAX_AGE_MS = 7 * 86_400_000;

export type SlotReport = {
  slotStart: string;
  activeSeconds: number;
  keyboard: number;
  mouse: number;
  apps?: { name: string; title?: string | null; seconds: number }[];
};

const int = (v: unknown, min: number, max: number) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
};

export type RecordResult = { accepted: number; skipped: number };

export async function recordActivity(tx: Tx, ctx: WsCtx, reports: SlotReport[]): Promise<RecordResult> {
  assertCan(ctx, "time.track");
  if (!Array.isArray(reports) || reports.length > MAX_SLOTS_PER_BATCH) throw new UserError(`Send at most ${MAX_SLOTS_PER_BATCH} slots at a time.`);
  const ws = ctx.workspace;
  if (!ws.track_activity && !ws.track_apps) return { accepted: 0, skipped: reports.length };

  let accepted = 0;
  let skipped = 0;
  for (const r of reports) {
    const start = new Date(r?.slotStart);
    const t = start.getTime();
    if (Number.isNaN(t) || t % (SLOT_SECONDS * 1000) !== 0 || t > Date.now() || Date.now() - t > MAX_AGE_MS) {
      skipped++;
      continue;
    }
    // Seconds of tracked time in this slot (any entry, running or not).
    const tracked = await tx.one<{ seconds: number }>(
      `SELECT coalesce(sum(extract(epoch FROM least(coalesce(ended_at, now()), $3::timestamptz + interval '10 minutes')
                                          - greatest(started_at, $3::timestamptz))), 0)::int AS seconds
         FROM time_entries
        WHERE workspace_id = $1 AND user_id = $2 AND deleted_at IS NULL
          AND started_at < $3::timestamptz + interval '10 minutes' AND coalesce(ended_at, now()) > $3::timestamptz`,
      [ws.id, ctx.userId, start],
    );
    const trackedSeconds = Math.min(SLOT_SECONDS, tracked?.seconds ?? 0);
    if (trackedSeconds <= 0) {
      skipped++;
      continue;
    }

    if (ws.track_activity) {
      const active = int(r.activeSeconds, 0, trackedSeconds);
      const pct = Math.round((active / trackedSeconds) * 100);
      await tx.q(
        `INSERT INTO activity_slots (workspace_id, user_id, slot_start, source, active_seconds, keyboard_events, mouse_events, activity_pct)
         VALUES ($1, $2, $3, 'desktop', $4, $5, $6, $7)
         ON CONFLICT (workspace_id, user_id, slot_start) DO UPDATE SET
           source = 'desktop', active_seconds = EXCLUDED.active_seconds, keyboard_events = EXCLUDED.keyboard_events,
           mouse_events = EXCLUDED.mouse_events, activity_pct = EXCLUDED.activity_pct, updated_at = now()`,
        [ws.id, ctx.userId, start, active, int(r.keyboard, 0, 100_000), int(r.mouse, 0, 100_000), pct],
      );
    }

    if (ws.track_apps) {
      await tx.q(`DELETE FROM app_usage WHERE workspace_id = $1 AND user_id = $2 AND slot_start = $3`, [ws.id, ctx.userId, start]);
      // Merge duplicates and keep the biggest apps.
      const merged = new Map<string, { name: string; title: string | null; seconds: number }>();
      for (const a of Array.isArray(r.apps) ? r.apps : []) {
        const name = String(a?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
        if (!name) continue;
        const title = ws.track_window_titles && a?.title ? String(a.title).replace(/\s+/g, " ").trim().slice(0, 300) || null : null;
        const key = `${name}\u0000${title ?? ""}`;
        const cur = merged.get(key) ?? { name, title, seconds: 0 };
        cur.seconds += int(a?.seconds, 0, SLOT_SECONDS);
        merged.set(key, cur);
      }
      const apps = [...merged.values()]
        .map((a) => ({ ...a, seconds: Math.min(a.seconds, trackedSeconds) }))
        .filter((a) => a.seconds > 0)
        .sort((a, b) => b.seconds - a.seconds)
        .slice(0, MAX_APPS_PER_SLOT);
      for (const a of apps) {
        await tx.q(
          `INSERT INTO app_usage (workspace_id, user_id, slot_start, app_name, window_title, seconds) VALUES ($1, $2, $3, $4, $5, $6)`,
          [ws.id, ctx.userId, start, a.name, a.title, a.seconds],
        );
      }
    }
    accepted++;
  }
  return { accepted, skipped };
}
