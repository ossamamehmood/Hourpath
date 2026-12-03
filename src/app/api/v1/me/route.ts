import { withDevice } from "@/server/api-v1";
import { getRunning } from "@/server/services/time";
import { enforceTimerPolicy } from "@/server/services/alerts";
import { can } from "@/lib/roles";
import type { Role } from "@/lib/roles";

export const runtime = "nodejs";

/** Who's signed in, their workspaces with each one's tracking policy, and the running timer. */
export async function GET(req: Request) {
  return withDevice(req, async (tx, auth) => {
    const user = await tx.one<{ id: string; name: string; email: string; timezone: string; avatar_updated_at: Date | null }>(
      `SELECT id, name, email, timezone, avatar_updated_at FROM users WHERE id = $1`,
      [auth.userId],
    );
    const workspaces = await tx.q<{
      id: string;
      slug: string;
      name: string;
      role: Role;
      timezone: string;
      screenshots_enabled: boolean;
      screenshot_interval_min: number;
      track_activity: boolean;
      track_apps: boolean;
      track_window_titles: boolean;
    }>(
      `SELECT w.id, w.slug, w.name, m.role, w.timezone, w.screenshots_enabled, w.screenshot_interval_min,
              w.track_activity, w.track_apps, w.track_window_titles
         FROM workspaces w JOIN memberships m ON m.workspace_id = w.id
        WHERE m.user_id = $1 AND m.status = 'active'
        ORDER BY w.created_at`,
      [auth.userId],
    );
    await enforceTimerPolicy(tx, auth.userId);
    const running = await getRunning(tx, auth.userId);
    return {
      user: user && {
        id: user.id,
        name: user.name,
        email: user.email,
        timezone: user.timezone,
        avatarVersion: user.avatar_updated_at ? new Date(user.avatar_updated_at).getTime() : null,
      },
      deviceId: auth.deviceId,
      workspaces: workspaces.map((w) => ({
        id: w.id,
        slug: w.slug,
        name: w.name,
        role: w.role,
        timezone: w.timezone,
        canTrack: can(w.role, "time.track"),
        policy: {
          screenshots: w.screenshots_enabled,
          screenshotIntervalMin: w.screenshot_interval_min,
          activity: w.track_activity,
          apps: w.track_apps,
          windowTitles: w.track_window_titles,
        },
      })),
      running: running && {
        id: running.id,
        workspaceSlug: running.workspace_slug,
        projectId: running.project_id,
        projectName: running.project_name,
        projectColor: running.project_color,
        taskId: running.task_id,
        description: running.description,
        startedAt: running.started_at,
        paused: Boolean(running.pause_started_at),
        pausedAt: running.pause_started_at,
        pausedSeconds: running.paused_seconds,
      },
      serverTime: new Date().toISOString(),
    };
  });
}
