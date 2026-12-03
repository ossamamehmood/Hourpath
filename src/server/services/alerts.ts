import "server-only";
import type { Tx } from "../db";
import { audit } from "./audit";
import { notify } from "./notifications";
import { DURATION_SQL, ENTRY_AMOUNT_SQL } from "./workspace";

/**
 * Two quiet guards against wrong numbers:
 *  - budget alerts: managers hear once when a project passes 80% and 100%
 *    of its budget (hours, or money for hourly projects);
 *  - long timers: people hear once when a timer passes 10 hours, and the
 *    workspace can stop timers left running past a limit.
 * Both run inside the tracking calls and never block them.
 */

const THRESHOLDS = [80, 100] as const;
export const LONG_TIMER_HOURS = 10;

export async function checkBudget(tx: Tx, workspaceId: string, projectId: string | null | undefined) {
  if (!projectId) return;
  try {
    const p = await tx.one<{
      name: string;
      slug: string;
      budget_minutes: number | null;
      budget_cents: number | null;
      billing_type: string;
      alerted: number;
      seconds: number;
      amount: number;
    }>(
      `SELECT p.name, w.slug, p.budget_minutes, p.budget_cents, p.billing_type, p.budget_alerted_pct AS alerted,
              coalesce(sum(${DURATION_SQL("e")}), 0)::float8 AS seconds,
              coalesce(sum(${ENTRY_AMOUNT_SQL("e", "p")}), 0)::float8 AS amount
         FROM projects p JOIN workspaces w ON w.id = p.workspace_id
         LEFT JOIN time_entries e ON e.project_id = p.id AND e.deleted_at IS NULL
        WHERE p.id = $1 AND p.workspace_id = $2
        GROUP BY p.id, w.slug`,
      [projectId, workspaceId],
    );
    if (!p) return;
    const ratio = p.budget_minutes
      ? p.seconds / (p.budget_minutes * 60)
      : p.budget_cents && p.billing_type === "hourly"
        ? p.amount / p.budget_cents
        : null;
    if (ratio === null) return;
    const pct = Math.floor(ratio * 100);
    // Below the first threshold again (budget raised, time removed): re-arm.
    if (pct < THRESHOLDS[0]) {
      if (p.alerted > 0) await tx.q(`UPDATE projects SET budget_alerted_pct = 0 WHERE id = $1`, [projectId]);
      return;
    }
    const crossed = [...THRESHOLDS].reverse().find((t) => pct >= t && t > p.alerted);
    if (!crossed) return;
    await tx.q(`UPDATE projects SET budget_alerted_pct = $2 WHERE id = $1`, [projectId, crossed]);
    const what = p.budget_minutes ? `${Math.round(p.budget_minutes / 60)}h` : "money";
    const title =
      crossed >= 100
        ? `${p.name} has used its whole ${what} budget (${pct}%)`
        : `${p.name} is at ${pct}% of its ${what} budget`;
    const managers = await tx.q<{ user_id: string }>(
      `SELECT user_id FROM memberships WHERE workspace_id = $1 AND status = 'active' AND role IN ('owner','admin','manager')`,
      [workspaceId],
    );
    for (const m of managers) {
      await notify(tx, { workspaceId, userId: m.user_id, kind: crossed >= 100 ? "budget_over" : "budget_warning", title, href: `/app/${p.slug}/projects/${projectId}` });
    }
  } catch (err) {
    // Alerts must never break tracking.
    console.error("[alerts] budget check failed", err);
  }
}

type Running = { id: string; workspace_id: string; slug: string; project_id: string | null; project_name: string | null; seconds: number; autostop: number | null; nudged: boolean; paused_seconds: number };

async function applyPolicy(tx: Tx, r: Running) {
  if (r.autostop && r.seconds >= r.autostop * 3600) {
    // End it so that exactly the limit counts as tracked.
    const stopped = await tx.one<{ id: string }>(
      `UPDATE time_entries
          SET paused_seconds = paused_seconds + CASE WHEN pause_started_at IS NOT NULL
                                 THEN floor(greatest(0, extract(epoch FROM (now() - pause_started_at))))::int ELSE 0 END,
              pause_started_at = NULL,
              updated_at = now()
        WHERE id = $1 AND ended_at IS NULL
        RETURNING id`,
      [r.id],
    );
    if (!stopped) return "none" as const;
    await tx.q(
      `UPDATE time_entries SET ended_at = least(now(), started_at + make_interval(secs => paused_seconds + $2 * 3600)) WHERE id = $1`,
      [r.id, r.autostop],
    );
    const user = await tx.one<{ user_id: string }>(`SELECT user_id FROM time_entries WHERE id = $1`, [r.id]);
    await notify(tx, {
      workspaceId: r.workspace_id,
      userId: user!.user_id,
      kind: "timer_autostopped",
      title: `Your timer${r.project_name ? ` on ${r.project_name}` : ""} ran ${r.autostop} hours, so it was stopped. Check the entry if you stopped earlier.`,
      href: `/app/${r.slug}/time`,
    });
    await audit(tx, { workspaceId: r.workspace_id, actorId: null, action: "timer.autostopped", targetType: "time_entry", targetId: r.id, metadata: { hours: r.autostop } });
    await checkBudget(tx, r.workspace_id, r.project_id);
    return "stopped" as const;
  }
  if (!r.nudged && r.seconds >= LONG_TIMER_HOURS * 3600) {
    await tx.q(`UPDATE time_entries SET long_nudged_at = now() WHERE id = $1`, [r.id]);
    const user = await tx.one<{ user_id: string }>(`SELECT user_id FROM time_entries WHERE id = $1`, [r.id]);
    await notify(tx, {
      workspaceId: r.workspace_id,
      userId: user!.user_id,
      kind: "timer_long",
      title: `Your timer${r.project_name ? ` on ${r.project_name}` : ""} has been running over ${LONG_TIMER_HOURS} hours. Still working?`,
      href: `/app/${r.slug}/time`,
    });
    return "nudged" as const;
  }
  return "none" as const;
}

const RUNNING_SQL = `SELECT e.id, e.workspace_id, w.slug, e.project_id, p.name AS project_name, ${DURATION_SQL("e")}::float8 AS seconds,
       w.timer_autostop_hours AS autostop, e.long_nudged_at IS NOT NULL AS nudged, e.paused_seconds
  FROM time_entries e JOIN workspaces w ON w.id = e.workspace_id LEFT JOIN projects p ON p.id = e.project_id
 WHERE e.ended_at IS NULL AND e.deleted_at IS NULL`;

/** One person's running timer: nudge or stop it. Called when they open the app or the desktop app syncs. */
export async function enforceTimerPolicy(tx: Tx, userId: string) {
  try {
    const r = await tx.one<Running>(`${RUNNING_SQL} AND e.user_id = $1 AND e.started_at < now() - interval '4 hours'`, [userId]);
    return r ? await applyPolicy(tx, r) : ("none" as const);
  } catch (err) {
    console.error("[alerts] timer policy failed", err);
    return "none" as const;
  }
}

/** Daily sweep across every workspace (system context). */
export async function sweepLongTimers(tx: Tx) {
  const rows = await tx.q<Running>(`${RUNNING_SQL} AND e.started_at < now() - interval '4 hours'`);
  let stopped = 0;
  let nudged = 0;
  for (const r of rows) {
    const res = await applyPolicy(tx, r);
    if (res === "stopped") stopped += 1;
    if (res === "nudged") nudged += 1;
  }
  return { stopped, nudged };
}
