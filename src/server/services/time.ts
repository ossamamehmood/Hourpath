import "server-only";
import type { Tx } from "../db";
import { can } from "@/lib/roles";
import { ForbiddenError, NotFoundError, UserError, fromDbError } from "../errors";
import { assertCan, assertProjectTrackable, DURATION_SQL, type WsCtx } from "./workspace";
import { audit } from "./audit";
import { checkBudget } from "./alerts";
import { notify } from "./notifications";

/**
 * Timer rules (all enforced on the server; the browser only displays):
 *  - Timestamps come from the database clock (now()), never from the client.
 *  - One running timer per person (partial unique index).
 *  - No overlapping entries per person (exclusion constraint).
 *  - Every create carries a client_request_id; retrying the same request
 *    returns the original entry instead of creating a duplicate.
 *  - A running timer survives refreshes, tab closes and network loss because
 *    its state lives only in the database.
 */

export type EntryRow = {
  id: string;
  user_id: string;
  user_name: string;
  project_id: string | null;
  project_name: string | null;
  project_color: string | null;
  client_name: string | null;
  task_id: string | null;
  task_name: string | null;
  description: string;
  billable: boolean;
  rate_cents: number | null;
  started_at: Date;
  ended_at: Date | null;
  pause_started_at: Date | null;
  paused_seconds: number;
  seconds: number;
  source: "timer" | "manual";
  locked: boolean;
};

const ENTRY_SELECT = `
  SELECT e.id, e.user_id, u.name AS user_name, e.project_id, p.name AS project_name, p.color AS project_color,
         c.name AS client_name, e.task_id, t.name AS task_name, e.description, e.billable, e.rate_cents,
         e.started_at, e.ended_at, e.pause_started_at, e.paused_seconds, e.source,
         ${DURATION_SQL("e")}::float8 AS seconds,
         EXISTS (
           SELECT 1 FROM timesheet_approvals a
            WHERE a.workspace_id = e.workspace_id AND a.user_id = e.user_id AND a.status = 'approved'
              AND a.week_start = (
                (e.started_at AT TIME ZONE w.timezone)::date
                - ((extract(dow FROM (e.started_at AT TIME ZONE w.timezone))::int - w.week_start + 7) % 7)
              )
         ) AS locked
    FROM time_entries e
    JOIN workspaces w ON w.id = e.workspace_id
    JOIN users u ON u.id = e.user_id
    LEFT JOIN projects p ON p.id = e.project_id
    LEFT JOIN clients c ON c.id = p.client_id
    LEFT JOIN tasks t ON t.id = e.task_id`;

async function rateFor(tx: Tx, ctx: WsCtx, project: { rate_cents: number | null } | null) {
  if (project?.rate_cents != null) return project.rate_cents;
  const m = await tx.one<{ rate_cents: number | null }>(
    `SELECT rate_cents FROM memberships WHERE workspace_id = $1 AND user_id = $2`,
    [ctx.workspace.id, ctx.userId],
  );
  return m?.rate_cents ?? ctx.workspace.default_rate_cents ?? null;
}

export async function getRunning(tx: Tx, userId: string) {
  const r = await tx.q<EntryRow & { workspace_slug: string; workspace_id: string }>(
    `${ENTRY_SELECT.replace("SELECT e.id,", "SELECT w.slug AS workspace_slug, e.workspace_id, e.id,")}
      WHERE e.user_id = $1 AND e.ended_at IS NULL AND e.deleted_at IS NULL`,
    [userId],
  );
  return r[0] ?? null;
}

type StartInput = {
  projectId?: string | null;
  taskId?: string | null;
  description?: string;
  billable?: boolean;
  clientRequestId: string;
  /** If another timer is running, stop it and start this one. */
  switchFrom?: boolean;
};

export async function startTimer(tx: Tx, ctx: WsCtx, input: StartInput) {
  assertCan(ctx, "time.track");
  // Idempotency: a retried request returns the entry it already created.
  const existing = await tx.one<{ id: string }>(
    `SELECT id FROM time_entries WHERE user_id = $1 AND client_request_id = $2`,
    [ctx.userId, input.clientRequestId],
  );
  if (existing) return { id: existing.id, duplicate: true };

  const running = await tx.one<{ id: string; workspace_id: string }>(
    `SELECT id, workspace_id FROM time_entries WHERE user_id = $1 AND ended_at IS NULL AND deleted_at IS NULL FOR UPDATE`,
    [ctx.userId],
  );
  if (running) {
    if (!input.switchFrom) throw new UserError("You already have a timer running. Stop it first, or switch to this one.");
    await stopEntry(tx, ctx.userId, running.id);
  }
  const project = await assertProjectTrackable(tx, ctx, input.projectId, input.taskId);
  const billable = input.billable ?? project?.billable ?? true;
  const rate = await rateFor(tx, ctx, project);
  try {
    const row = await tx.one<{ id: string }>(
      `INSERT INTO time_entries (workspace_id, user_id, project_id, task_id, description, billable, rate_cents, started_at, source, client_request_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7,
               -- Start no earlier than the end of the person's latest entry, so a
               -- quick stop-then-start (or a switch) can never overlap.
               greatest(date_trunc('second', now()),
                        coalesce((SELECT max(ended_at) FROM time_entries
                                   WHERE user_id = $2 AND deleted_at IS NULL AND ended_at > now() - interval '1 minute'
                                     AND ended_at <= now() + interval '5 minutes'), '-infinity'::timestamptz)),
               'timer', $8, $2) RETURNING id`,
      [
        ctx.workspace.id,
        ctx.userId,
        input.projectId ?? null,
        input.taskId ?? null,
        (input.description ?? "").slice(0, 2000),
        billable,
        rate,
        input.clientRequestId,
      ],
    );
    await checkBudget(tx, ctx.workspace.id, input.projectId);
    return { id: row!.id, duplicate: false };
  } catch (err) {
    throw fromDbError(err) ?? err;
  }
}

/** Stops an entry owned by userId. Caps runaway timers at 24 hours. */
async function stopEntry(tx: Tx, userId: string, entryId: string, endAt: Date | null = null) {
  // endAt (optional, in the past) lets the desktop app drop idle time: "stop at 14:05, when you went idle".
  return tx.one<{ id: string; capped: boolean }>(
    `UPDATE time_entries
        SET paused_seconds = paused_seconds + CASE WHEN pause_started_at IS NOT NULL
                               THEN floor(greatest(0, extract(epoch FROM (least(now(), started_at + interval '24 hours', coalesce($3::timestamptz, now())) - pause_started_at))))::int ELSE 0 END,
            pause_started_at = NULL,
            ended_at = greatest(started_at + interval '1 second',
                                date_trunc('second', least(now(), started_at + interval '24 hours', coalesce($3::timestamptz, now())))),
            updated_at = now()
      WHERE id = $1 AND user_id = $2 AND ended_at IS NULL
      RETURNING id, (now() > started_at + interval '24 hours') AS capped`,
    [entryId, userId, endAt],
  );
}

export async function stopTimer(tx: Tx, ctx: WsCtx, opts: { endAt?: Date | null } = {}) {
  const endAt = opts.endAt ?? null;
  if (endAt && (Number.isNaN(endAt.getTime()) || Date.now() - endAt.getTime() > 86_400_000)) throw new UserError("Pick a stop time within the last day.");
  const running = await tx.one<{ id: string; workspace_id: string }>(
    `SELECT id, workspace_id FROM time_entries WHERE user_id = $1 AND ended_at IS NULL AND deleted_at IS NULL FOR UPDATE`,
    [ctx.userId],
  );
  // Stopping when nothing runs is a no-op, so a retried stop is harmless.
  if (!running) return { stopped: false as const };
  const r = await stopEntry(tx, ctx.userId, running.id, endAt);
  const p = await tx.one<{ project_id: string | null }>(`SELECT project_id FROM time_entries WHERE id = $1`, [running.id]);
  await checkBudget(tx, running.workspace_id, p?.project_id);
  return { stopped: true as const, id: running.id, capped: Boolean(r?.capped) };
}

export async function pauseTimer(tx: Tx, ctx: WsCtx) {
  const r = await tx.one<{ id: string }>(
    `UPDATE time_entries SET pause_started_at = date_trunc('second', now()), updated_at = now()
      WHERE user_id = $1 AND ended_at IS NULL AND deleted_at IS NULL AND pause_started_at IS NULL RETURNING id`,
    [ctx.userId],
  );
  return { paused: Boolean(r) };
}

export async function resumeTimer(tx: Tx, ctx: WsCtx) {
  const r = await tx.one<{ id: string }>(
    `UPDATE time_entries
        SET paused_seconds = paused_seconds + floor(greatest(0, extract(epoch FROM (now() - pause_started_at))))::int,
            pause_started_at = NULL, updated_at = now()
      WHERE user_id = $1 AND ended_at IS NULL AND deleted_at IS NULL AND pause_started_at IS NOT NULL RETURNING id`,
    [ctx.userId],
  );
  return { resumed: Boolean(r) };
}

export async function updateRunning(
  tx: Tx,
  ctx: WsCtx,
  input: { projectId?: string | null; taskId?: string | null; description?: string; billable?: boolean },
) {
  const running = await tx.one<{ id: string; workspace_id: string }>(
    `SELECT id, workspace_id FROM time_entries WHERE user_id = $1 AND ended_at IS NULL AND deleted_at IS NULL`,
    [ctx.userId],
  );
  if (!running || running.workspace_id !== ctx.workspace.id) throw new NotFoundError("Running timer");
  const project = await assertProjectTrackable(tx, ctx, input.projectId, input.taskId);
  await tx.q(
    `UPDATE time_entries SET project_id = $2, task_id = $3, description = $4, billable = coalesce($5, billable),
            rate_cents = $6, updated_at = now() WHERE id = $1`,
    [running.id, input.projectId ?? null, input.taskId ?? null, (input.description ?? "").slice(0, 2000), input.billable ?? null, await rateFor(tx, ctx, project)],
  );
}

/* ------------------------------------------------------------------------- */
/* Manual entries and editing                                                 */
/* ------------------------------------------------------------------------- */

const MAX_SECONDS = 24 * 3600;

function validateRange(startedAt: Date, endedAt: Date) {
  if (Number.isNaN(startedAt.getTime()) || Number.isNaN(endedAt.getTime())) throw new UserError("Enter a valid start and end.", "startedAt");
  if (endedAt <= startedAt) throw new UserError("End time must be after the start time.", "endedAt");
  if ((endedAt.getTime() - startedAt.getTime()) / 1000 > MAX_SECONDS) throw new UserError("A single entry can't be longer than 24 hours.", "endedAt");
  if (endedAt.getTime() > Date.now() + 5 * 60_000) throw new UserError("Entries can't end in the future.", "endedAt");
}

export async function assertWeekOpen(tx: Tx, ctx: WsCtx, userId: string, at: Date) {
  if (can(ctx.role, "time.edit_all")) return; // managers can still correct approved weeks
  const locked = await tx.one(
    `SELECT 1 FROM timesheet_approvals a JOIN workspaces w ON w.id = a.workspace_id
      WHERE a.workspace_id = $1 AND a.user_id = $2 AND a.status IN ('approved','submitted')
        AND a.week_start = (($3::timestamptz AT TIME ZONE w.timezone)::date
             - ((extract(dow FROM ($3::timestamptz AT TIME ZONE w.timezone))::int - w.week_start + 7) % 7))`,
    [ctx.workspace.id, userId, at],
  );
  if (locked) throw new UserError("That week has been submitted or approved and is locked. Ask a manager to reopen it.");
}

export async function createManualEntry(
  tx: Tx,
  ctx: WsCtx,
  input: {
    projectId?: string | null;
    taskId?: string | null;
    description?: string;
    billable?: boolean;
    startedAt: Date;
    endedAt: Date;
    clientRequestId: string;
    userId?: string;
  },
) {
  assertCan(ctx, "time.track");
  const targetUser = input.userId ?? ctx.userId;
  if (targetUser !== ctx.userId) {
    assertCan(ctx, "time.edit_all");
    const m = await tx.one(`SELECT 1 FROM memberships WHERE workspace_id=$1 AND user_id=$2 AND role <> 'client_viewer'`, [ctx.workspace.id, targetUser]);
    if (!m) throw new NotFoundError("Person");
  }
  const existing = await tx.one<{ id: string }>(
    `SELECT id FROM time_entries WHERE user_id = $1 AND client_request_id = $2`,
    [targetUser, input.clientRequestId],
  );
  if (existing) return { id: existing.id, duplicate: true };
  validateRange(input.startedAt, input.endedAt);
  await assertWeekOpen(tx, ctx, targetUser, input.startedAt);
  const project = await assertProjectTrackable(tx, ctx, input.projectId, input.taskId);
  const rate = await rateFor(tx, ctx, project);
  try {
    const row = await tx.one<{ id: string }>(
      `INSERT INTO time_entries (workspace_id, user_id, project_id, task_id, description, billable, rate_cents, started_at, ended_at, source, client_request_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,date_trunc('second',$8::timestamptz),date_trunc('second',$9::timestamptz),'manual',$10,$11) RETURNING id`,
      [
        ctx.workspace.id,
        targetUser,
        input.projectId ?? null,
        input.taskId ?? null,
        (input.description ?? "").slice(0, 2000),
        input.billable ?? project?.billable ?? true,
        rate,
        input.startedAt,
        input.endedAt,
        input.clientRequestId,
        ctx.userId,
      ],
    );
    if (targetUser !== ctx.userId) {
      await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "time.edited_for_other", targetType: "time_entry", targetId: row!.id, metadata: { created: true } });
    }
    await checkBudget(tx, ctx.workspace.id, input.projectId);
    return { id: row!.id, duplicate: false };
  } catch (err) {
    throw fromDbError(err) ?? err;
  }
}

async function loadEditable(tx: Tx, ctx: WsCtx, id: string) {
  const e = await tx.one<{ id: string; user_id: string; started_at: Date; ended_at: Date | null; invoice_label: string | null }>(
    `SELECT e.id, e.user_id, e.started_at, e.ended_at,
            CASE WHEN i.id IS NULL THEN NULL ELSE coalesce(i.number, 'a draft invoice') END AS invoice_label
       FROM time_entries e LEFT JOIN invoices i ON i.id = e.invoice_id
      WHERE e.id = $1 AND e.workspace_id = $2 AND e.deleted_at IS NULL`,
    [id, ctx.workspace.id],
  );
  if (!e) throw new NotFoundError("Time entry");
  if (e.user_id !== ctx.userId && !can(ctx.role, "time.edit_all")) throw new ForbiddenError("You can only edit your own time.");
  if (e.invoice_label) throw new UserError(`This time is billed on ${e.invoice_label}. Delete the draft or void the invoice to change it.`);
  await assertWeekOpen(tx, ctx, e.user_id, e.started_at);
  return e;
}

export async function updateEntry(
  tx: Tx,
  ctx: WsCtx,
  id: string,
  input: { projectId?: string | null; taskId?: string | null; description?: string; billable?: boolean; startedAt?: Date; endedAt?: Date },
) {
  const e = await loadEditable(tx, ctx, id);
  const startedAt = input.startedAt ?? new Date(e.started_at);
  const endedAt = e.ended_at ? (input.endedAt ?? new Date(e.ended_at)) : null;
  if (endedAt) validateRange(startedAt, endedAt);
  if (input.startedAt) await assertWeekOpen(tx, ctx, e.user_id, input.startedAt);
  const project = await assertProjectTrackable(tx, ctx, input.projectId, input.taskId);
  try {
    await tx.q(
      `UPDATE time_entries SET project_id=$2, task_id=$3, description=$4, billable=coalesce($5, billable),
              started_at=date_trunc('second',$6::timestamptz),
              ended_at=CASE WHEN ended_at IS NULL THEN NULL ELSE date_trunc('second',$7::timestamptz) END,
              paused_seconds = CASE WHEN ended_at IS NULL THEN paused_seconds ELSE 0 END,
              rate_cents = coalesce($8, rate_cents), updated_at=now()
        WHERE id=$1`,
      [id, input.projectId ?? null, input.taskId ?? null, (input.description ?? "").slice(0, 2000), input.billable ?? null, startedAt, endedAt, project?.rate_cents ?? null],
    );
  } catch (err) {
    throw fromDbError(err) ?? err;
  }
  await checkBudget(tx, ctx.workspace.id, input.projectId);
  if (e.user_id !== ctx.userId) {
    await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "time.edited_for_other", targetType: "time_entry", targetId: id });
  }
}

export async function deleteEntry(tx: Tx, ctx: WsCtx, id: string) {
  const e = await loadEditable(tx, ctx, id);
  await tx.q(`UPDATE time_entries SET deleted_at = now(), ended_at = coalesce(ended_at, greatest(started_at + interval '1 second', now())), pause_started_at = NULL, updated_at = now() WHERE id = $1`, [id]);
  if (e.user_id !== ctx.userId) {
    await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "time.deleted_for_other", targetType: "time_entry", targetId: id });
  }
}

export async function listEntries(
  tx: Tx,
  ctx: WsCtx,
  opts: { from: Date; to: Date; userId?: string | "all"; projectId?: string; limit?: number },
) {
  const userFilter = opts.userId === "all" ? null : (opts.userId ?? ctx.userId);
  if (userFilter !== ctx.userId) assertCan(ctx, "time.view_all");
  const rows = await tx.q<EntryRow>(
    `${ENTRY_SELECT}
      WHERE e.workspace_id = $1 AND e.deleted_at IS NULL
        AND e.started_at >= $2 AND e.started_at < $3
        AND ($4::uuid IS NULL OR e.user_id = $4)
        AND ($5::uuid IS NULL OR e.project_id = $5)
      ORDER BY e.started_at DESC
      LIMIT $6`,
    [ctx.workspace.id, opts.from, opts.to, userFilter, opts.projectId ?? null, opts.limit ?? 500],
  );
  if (!can(ctx.role, "rates.view")) rows.forEach((r) => (r.rate_cents = null));
  return rows;
}

/* ------------------------------------------------------------------------- */
/* Timesheets                                                                 */
/* ------------------------------------------------------------------------- */

export type TimesheetCell = { user_id: string; project_id: string | null; day: string; seconds: number; billable_seconds: number };

/** Day-bucketed totals in the workspace time zone. Entries count on the day they start. */
export async function timesheet(
  tx: Tx,
  ctx: WsCtx,
  opts: { from: string; to: string; userId?: string | "all" },
) {
  const userFilter = opts.userId === "all" ? null : (opts.userId ?? ctx.userId);
  if (userFilter !== ctx.userId) assertCan(ctx, "time.view_all");
  return tx.q<TimesheetCell>(
    `SELECT e.user_id, e.project_id, to_char((e.started_at AT TIME ZONE w.timezone)::date, 'YYYY-MM-DD') AS day,
            sum(${DURATION_SQL("e")})::float8 AS seconds,
            coalesce(sum(${DURATION_SQL("e")}) FILTER (WHERE e.billable), 0)::float8 AS billable_seconds
       FROM time_entries e JOIN workspaces w ON w.id = e.workspace_id
      WHERE e.workspace_id = $1 AND e.deleted_at IS NULL
        AND (e.started_at AT TIME ZONE w.timezone)::date BETWEEN $2::date AND $3::date
        AND ($4::uuid IS NULL OR e.user_id = $4)
      GROUP BY 1, 2, 3`,
    [ctx.workspace.id, opts.from, opts.to, userFilter],
  );
}

export async function approvalsFor(tx: Tx, ctx: WsCtx, weekStart: string) {
  return tx.q<{ id: string; user_id: string; status: "submitted" | "approved" | "rejected"; note: string | null; reviewed_by_name: string | null; submitted_at: Date }>(
    `SELECT a.id, a.user_id, a.status, a.note, a.submitted_at, u.name AS reviewed_by_name
       FROM timesheet_approvals a LEFT JOIN users u ON u.id = a.reviewed_by
      WHERE a.workspace_id = $1 AND a.week_start = $2::date
        AND ($3::boolean OR a.user_id = $4)`,
    [ctx.workspace.id, weekStart, can(ctx.role, "timesheets.approve"), ctx.userId],
  );
}

export async function submitTimesheet(tx: Tx, ctx: WsCtx, weekStart: string) {
  assertCan(ctx, "time.track");
  await tx.q(
    `INSERT INTO timesheet_approvals (workspace_id, user_id, week_start, status) VALUES ($1,$2,$3::date,'submitted')
     ON CONFLICT (workspace_id, user_id, week_start)
     DO UPDATE SET status='submitted', submitted_at=now(), reviewed_by=NULL, reviewed_at=NULL, note=NULL
       WHERE timesheet_approvals.status = 'rejected'`,
    [ctx.workspace.id, ctx.userId, weekStart],
  );
  await audit(tx, { workspaceId: ctx.workspace.id, actorId: ctx.userId, action: "timesheet.submitted", metadata: { weekStart } });
  const approvers = await tx.q<{ user_id: string }>(
    `SELECT user_id FROM memberships WHERE workspace_id=$1 AND status='active' AND role IN ('owner','admin','manager','lead') AND user_id <> $2`,
    [ctx.workspace.id, ctx.userId],
  );
  for (const a of approvers) {
    await notify(tx, {
      workspaceId: ctx.workspace.id,
      userId: a.user_id,
      kind: "timesheet_submitted",
      title: `A timesheet for the week of ${weekStart} is waiting for review`,
      href: `/app/${ctx.workspace.slug}/timesheets?scope=team&week=${weekStart}`,
    });
  }
}

export async function reviewTimesheet(
  tx: Tx,
  ctx: WsCtx,
  input: { userId: string; weekStart: string; decision: "approved" | "rejected" | "reopen"; note?: string },
) {
  assertCan(ctx, "timesheets.approve");
  if (input.userId === ctx.userId && ctx.role !== "owner") throw new ForbiddenError("Someone else needs to review your own timesheet.");
  if (input.decision === "reopen") {
    await tx.q(`DELETE FROM timesheet_approvals WHERE workspace_id=$1 AND user_id=$2 AND week_start=$3::date`, [ctx.workspace.id, input.userId, input.weekStart]);
  } else {
    await tx.q(
      `INSERT INTO timesheet_approvals (workspace_id, user_id, week_start, status, reviewed_by, reviewed_at, note)
       VALUES ($1,$2,$3::date,$4,$5,now(),$6)
       ON CONFLICT (workspace_id, user_id, week_start) DO UPDATE SET status=$4, reviewed_by=$5, reviewed_at=now(), note=$6`,
      [ctx.workspace.id, input.userId, input.weekStart, input.decision, ctx.userId, input.note ?? null],
    );
  }
  await audit(tx, {
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: input.decision === "approved" ? "timesheet.approved" : "timesheet.rejected",
    targetType: "user",
    targetId: input.userId,
    metadata: { weekStart: input.weekStart, decision: input.decision },
  });
  if (input.decision !== "reopen") {
    await notify(tx, {
      workspaceId: ctx.workspace.id,
      userId: input.userId,
      kind: `timesheet_${input.decision}`,
      title: `Your timesheet for the week of ${input.weekStart} was ${input.decision}${input.note ? `: ${input.note}` : ""}`,
      href: `/app/${ctx.workspace.slug}/timesheets?week=${input.weekStart}`,
    });
  }
}
