import "server-only";
import type { Tx } from "../db";
import { addDays, duration, todayIn, weekStartOf } from "@/lib/format";
import { notify } from "./notifications";
import { DURATION_SQL } from "./workspace";

/**
 * Weekly messages, run by the daily cron (system context):
 *  - on the first day of a workspace's week, each client viewer gets last
 *    week's hours on their projects, with a link to approve them;
 *  - on Fridays, in workspaces that ask for weekly timesheets, people with
 *    time this week who haven't submitted it get a reminder.
 * Each goes out once per workspace per day; they arrive as notifications
 * and, when email is set up, as emails.
 */
export async function sendWeeklyMessages(tx: Tx) {
  const workspaces = await tx.q<{ id: string; slug: string; name: string; timezone: string; week_start: number; approval: boolean; digest: string | null; reminder: string | null }>(
    `SELECT id, slug, name, timezone, week_start, require_timesheet_approval AS approval,
            to_char(digest_sent_for, 'YYYY-MM-DD') AS digest, to_char(reminder_sent_for, 'YYYY-MM-DD') AS reminder
       FROM workspaces`,
  );
  let digests = 0;
  let reminders = 0;
  for (const w of workspaces) {
    const today = todayIn(w.timezone);
    const dow = new Date(`${today}T00:00:00Z`).getUTCDay();

    if (dow === w.week_start && w.digest !== today) {
      const from = addDays(weekStartOf(today, w.week_start), -7);
      const to = addDays(from, 6);
      const rows = await tx.q<{ user_id: string; client_name: string; seconds: number }>(
        `SELECT m.user_id, c.name AS client_name,
                coalesce((SELECT sum(${DURATION_SQL("e")}) FROM time_entries e JOIN projects p ON p.id = e.project_id
                           WHERE e.workspace_id = m.workspace_id AND p.client_id = m.client_id AND e.deleted_at IS NULL
                             AND (e.started_at AT TIME ZONE $2)::date BETWEEN $3::date AND $4::date), 0)::float8 AS seconds
           FROM memberships m JOIN clients c ON c.id = m.client_id
          WHERE m.workspace_id = $1 AND m.status = 'active' AND m.role = 'client_viewer'`,
        [w.id, w.timezone, from, to],
      );
      for (const r of rows.filter((x) => x.seconds > 0)) {
        await notify(tx, {
          workspaceId: w.id,
          userId: r.user_id,
          kind: "weekly_digest",
          title: `${duration(r.seconds)} on ${r.client_name}'s projects last week`,
          href: `/app/${w.slug}/timesheets?week=${from}`,
        });
        digests += 1;
      }
      await tx.q(`UPDATE workspaces SET digest_sent_for = $2::date WHERE id = $1`, [w.id, today]);
    }

    if (dow === 5 && w.approval && w.reminder !== today) {
      const week = weekStartOf(today, w.week_start);
      const people = await tx.q<{ user_id: string }>(
        `SELECT DISTINCT e.user_id FROM time_entries e JOIN memberships m ON m.workspace_id = e.workspace_id AND m.user_id = e.user_id
          WHERE e.workspace_id = $1 AND e.deleted_at IS NULL AND m.status = 'active' AND m.role <> 'client_viewer'
            AND (e.started_at AT TIME ZONE $2)::date >= $3::date
            AND NOT EXISTS (SELECT 1 FROM timesheet_approvals a WHERE a.workspace_id = e.workspace_id AND a.user_id = e.user_id AND a.week_start = $3::date)`,
        [w.id, w.timezone, week],
      );
      for (const p of people) {
        await notify(tx, { workspaceId: w.id, userId: p.user_id, kind: "timesheet_reminder", title: `Submit your timesheet for the week of ${week}`, href: `/app/${w.slug}/timesheets?week=${week}` });
        reminders += 1;
      }
      await tx.q(`UPDATE workspaces SET reminder_sent_for = $2::date WHERE id = $1`, [w.id, today]);
    }
  }
  return { digests, reminders };
}
