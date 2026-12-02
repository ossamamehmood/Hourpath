import "server-only";
import type { EntryRow } from "../services/time";
import type { ProjectRow, TaskRow } from "../services/workspace";
import type { EntryDTO, ProjectOption, RunningDTO, TaskOption } from "@/components/app/types";

const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

export function toRunningDTO(r: (EntryRow & { workspace_slug: string }) | null): RunningDTO | null {
  if (!r) return null;
  return {
    id: r.id,
    workspaceSlug: r.workspace_slug,
    startedAt: iso(r.started_at)!,
    pauseStartedAt: iso(r.pause_started_at),
    pausedSeconds: r.paused_seconds,
    description: r.description,
    projectId: r.project_id,
    projectName: r.project_name,
    projectColor: r.project_color,
    taskId: r.task_id,
    billable: r.billable,
  };
}

export function toEntryDTO(e: EntryRow): EntryDTO {
  return {
    id: e.id,
    userId: e.user_id,
    userName: e.user_name,
    projectId: e.project_id,
    projectName: e.project_name,
    projectColor: e.project_color,
    clientName: e.client_name,
    taskId: e.task_id,
    taskName: e.task_name,
    description: e.description,
    billable: e.billable,
    startedAt: iso(e.started_at)!,
    endedAt: iso(e.ended_at),
    seconds: e.seconds,
    source: e.source,
    locked: e.locked,
  };
}

export function toProjectOptions(rows: ProjectRow[]): ProjectOption[] {
  return rows
    .filter((p) => !p.archived_at)
    .map((p) => ({ id: p.id, name: p.name, color: p.color, clientName: p.client_name, billable: p.billable }));
}

export function toTaskOptions(rows: TaskRow[]): TaskOption[] {
  return rows.map((t) => ({ id: t.id, projectId: t.project_id, name: t.name, status: t.status }));
}
