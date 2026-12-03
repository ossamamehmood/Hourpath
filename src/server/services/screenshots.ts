import "server-only";
import type { Tx } from "../db";
import { can } from "@/lib/roles";
import { ForbiddenError, NotFoundError, UserError } from "../errors";
import { open, seal } from "../vault";
import { audit } from "./audit";
import type { WsCtx } from "./workspace";

const MAX_BYTES = 600_000;
export const THUMB_MAX_BYTES = 60_000;

/**
 * Stores one browser screen capture. Accepted only when:
 *  - the workspace has capture enabled
 *  - the uploader has a timer running in this workspace and it isn't paused
 *  - there is at most one capture per screen in each clock-aligned interval window, so a script can't flood it
 * Images are encrypted with AES-256-GCM before they reach the database.
 */
export async function storeScreenshot(
  tx: Tx,
  ctx: WsCtx,
  input: {
    bytes: Buffer;
    mime: "image/jpeg" | "image/webp";
    width: number;
    height: number;
    thumb?: Buffer | null;
    /** Desktop app only. Browser captures are always "now" on screen 0. */
    source?: "web" | "desktop";
    screenIndex?: number;
    /** When the desktop app took it, for uploads from its offline queue (up to 24 hours late). */
    capturedAt?: Date | null;
  },
) {
  const source = input.source ?? "web";
  const screenIndex = Math.max(0, Math.min(15, Math.trunc(input.screenIndex ?? 0)));
  const late = input.capturedAt && Date.now() - input.capturedAt.getTime() > 60_000 ? input.capturedAt : null;
  if (input.capturedAt) {
    const t = input.capturedAt.getTime();
    if (Number.isNaN(t) || t > Date.now() + 60_000 || Date.now() - t > 86_400_000) throw new UserError("Capture time is out of range.");
  }
  if (!ctx.workspace.screenshots_enabled) throw new ForbiddenError("Screen capture is turned off for this workspace.");
  if (!can(ctx.role, "time.track")) throw new ForbiddenError();
  if (input.bytes.length === 0 || input.bytes.length > MAX_BYTES) throw new UserError("Capture is too large.");
  if (input.width > 4096 || input.height > 4096 || input.width < 16 || input.height < 16) throw new UserError("Unexpected image size.");
  // Live captures need a running, unpaused timer. Late ones (offline queue)
  // need an entry that covered the moment they were taken.
  const entry = late
    ? await tx.one<{ id: string; paused: boolean }>(
        `SELECT id, false AS paused FROM time_entries
          WHERE user_id = $1 AND workspace_id = $2 AND deleted_at IS NULL
            AND started_at <= $3 AND coalesce(ended_at, now()) >= $3
          ORDER BY started_at DESC LIMIT 1`,
        [ctx.userId, ctx.workspace.id, late],
      )
    : await tx.one<{ id: string; paused: boolean }>(
        `SELECT id, (pause_started_at IS NOT NULL) AS paused FROM time_entries
          WHERE user_id = $1 AND workspace_id = $2 AND ended_at IS NULL AND deleted_at IS NULL`,
        [ctx.userId, ctx.workspace.id],
      );
  if (!entry) throw new UserError(late ? "No tracked time at that moment." : "Captures are only saved while your timer is running.");
  if (entry.paused) throw new UserError("Captures are not saved while the timer is paused.");
  // One capture per screen in each interval window, aligned to the clock
  // (with a 10-minute interval: one in 9:00-9:10, one in 9:10-9:20, ...).
  // Apps pick a random moment inside each window, so every 10-minute block
  // gets its screenshot and nobody can predict when.
  const windowSecs = ctx.workspace.screenshot_interval_min * 60;
  const recent = await tx.one(
    `SELECT 1 FROM screenshots WHERE user_id = $1 AND workspace_id = $2 AND screen_index = $5
        AND floor(extract(epoch FROM captured_at) / $4) = floor(extract(epoch FROM coalesce($3::timestamptz, now())) / $4)`,
    [ctx.userId, ctx.workspace.id, late, windowSecs, screenIndex],
  );
  if (recent) throw new UserError("This screen already has a capture for this interval.");

  const id = crypto.randomUUID();
  const sealed = seal(input.bytes, `${ctx.workspace.id}:${id}`);
  const thumb = input.thumb && input.thumb.length <= THUMB_MAX_BYTES ? seal(input.thumb, `${ctx.workspace.id}:${id}:thumb`) : null;
  await tx.q(
    `INSERT INTO screenshots (id, workspace_id, user_id, time_entry_id, mime, width, height, bytes, data, thumb,
                              captured_at, slot_start, source, screen_index)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, coalesce($11::timestamptz, now()),
             to_timestamp(floor(extract(epoch FROM coalesce($11::timestamptz, now())) / 600) * 600), $12, $13)`,
    [id, ctx.workspace.id, ctx.userId, entry.id, input.mime, input.width, input.height, input.bytes.length, sealed, thumb,
     late, source, screenIndex],
  );
  // Retention runs opportunistically on every write, plus the daily cron.
  await tx.q(
    `DELETE FROM screenshots WHERE workspace_id = $1 AND captured_at < now() - make_interval(days => $2)`,
    [ctx.workspace.id, ctx.workspace.screenshot_retention_days],
  );
  return { id };
}

export async function listScreenshots(tx: Tx, ctx: WsCtx, opts: { userId?: string; day?: string }) {
  const target = opts.userId ?? ctx.userId;
  if (target !== ctx.userId && !can(ctx.role, "screenshots.view_all")) throw new ForbiddenError();
  return tx.q<{ id: string; captured_at: Date; width: number; height: number; bytes: number; project_name: string | null; description: string | null }>(
    `SELECT s.id, s.captured_at, s.width, s.height, s.bytes, p.name AS project_name, e.description
       FROM screenshots s LEFT JOIN time_entries e ON e.id = s.time_entry_id LEFT JOIN projects p ON p.id = e.project_id
       JOIN workspaces w ON w.id = s.workspace_id
      WHERE s.workspace_id = $1 AND s.user_id = $2
        AND ($3::date IS NULL OR (s.captured_at AT TIME ZONE w.timezone)::date = $3::date)
      ORDER BY s.captured_at DESC LIMIT 200`,
    [ctx.workspace.id, target, opts.day ?? null],
  );
}

/** One screenshot, decrypted. variant "thumb" returns the small preview when there is one. */
export async function readScreenshot(tx: Tx, ctx: WsCtx, id: string, variant: "full" | "thumb" = "full") {
  const s = await tx.one<{ user_id: string; mime: string; data: Buffer | Uint8Array; thumb: Buffer | Uint8Array | null; for_client: boolean }>(
    `SELECT s.user_id, s.mime, s.data, ${variant === "thumb" ? "s.thumb" : "NULL::bytea AS thumb"},
            ($3::uuid IS NOT NULL AND EXISTS (
              SELECT 1 FROM time_entries e JOIN projects p ON p.id = e.project_id
               WHERE e.workspace_id = s.workspace_id AND e.user_id = s.user_id AND e.deleted_at IS NULL AND p.client_id = $3
                 AND e.started_at <= s.captured_at AND coalesce(e.ended_at, 'infinity'::timestamptz) >= s.captured_at)) AS for_client
       FROM screenshots s WHERE s.id = $1 AND s.workspace_id = $2`,
    [id, ctx.workspace.id, ctx.role === "client_viewer" && ctx.workspace.client_portal_details ? ctx.clientId : null],
  );
  if (!s) throw new NotFoundError("Screenshot");
  // Client viewers see captures taken while their project's timer ran, when the workspace allows it.
  if (s.user_id !== ctx.userId && !can(ctx.role, "screenshots.view_all") && !s.for_client) throw new NotFoundError("Screenshot");
  if (variant === "thumb" && s.thumb) return { mime: "image/webp", body: open(s.thumb, `${ctx.workspace.id}:${id}:thumb`) };
  return { mime: s.mime, body: open(s.data, `${ctx.workspace.id}:${id}`) };
}

export async function deleteScreenshot(tx: Tx, ctx: WsCtx, id: string) {
  const s = await tx.one<{ user_id: string }>(`SELECT user_id FROM screenshots WHERE id = $1 AND workspace_id = $2`, [id, ctx.workspace.id]);
  if (!s) throw new NotFoundError("Screenshot");
  // The captured person can always delete their own captures.
  if (s.user_id !== ctx.userId && !can(ctx.role, "screenshots.view_all")) throw new NotFoundError("Screenshot");
  await tx.q(`DELETE FROM screenshots WHERE id = $1`, [id]);
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "screenshot.deleted", targetType: "screenshot", targetId: id });
}

/** Daily retention sweep across all workspaces (system context). */
export async function purgeExpiredScreenshots(tx: Tx) {
  const r = await tx.q(
    `DELETE FROM screenshots s USING workspaces w
      WHERE w.id = s.workspace_id
        AND s.captured_at < now() - make_interval(days => w.screenshot_retention_days)
      RETURNING s.id`,
  );
  return r.length;
}
