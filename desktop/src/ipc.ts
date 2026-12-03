import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Mirrors engine::View in Rust. The window only ever displays this. */
export type Policy = {
  screenshots: boolean;
  screenshotIntervalMin: number;
  activity: boolean;
  apps: boolean;
  windowTitles: boolean;
};

export type Workspace = { id: string; slug: string; name: string; role: string; canTrack: boolean; policy: Policy };

export type Running = {
  id: string;
  workspaceSlug: string;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  taskId: string | null;
  description: string;
  startedAt: string;
  paused: boolean;
  pausedAt: string | null;
  pausedSeconds: number;
};

export type View = {
  phase: "signedOut" | "waiting" | "loading" | "ready";
  platform: "windows" | "macos" | "linux";
  version: string;
  server: string;
  user: { id: string; name: string; email: string } | null;
  workspaces: Workspace[];
  workspace: string | null;
  running: Running | null;
  clockOffsetMs: number;
  online: boolean;
  waiting: { userCode: string; url: string; expiresAt: string } | null;
  pendingShots: number;
  pendingSlots: number;
  lastShot: string | null;
  recording: Policy | null;
  idle: { since: string; minutes: number } | null;
  idleMinutes: number;
  seenPrivacy: boolean;
  notice: string | null;
};

export type Project = {
  id: string;
  name: string;
  color: string;
  clientName: string | null;
  billable: boolean;
  tasks: { id: string; name: string }[];
};

export type UpdateInfo = { current: string; latest: string | null; newer: boolean; url: string; automatic: boolean };
export type UpdateProgress = { phase: "downloading" | "installing"; downloaded: number; total: number | null };

export const ipc = {
  state: () => invoke<View>("get_state"),
  onState: (fn: (v: View) => void) => listen<View>("state", (e) => fn(e.payload)),
  loginPassword: (email: string, password: string) => invoke<void>("login_password", { email, password }),
  loginBrowser: () => invoke<View["waiting"]>("login_browser"),
  openApprovalAgain: () => invoke<void>("open_approval_again"),
  cancelLogin: () => invoke<void>("cancel_login"),
  logout: () => invoke<void>("logout"),
  selectWorkspace: (slug: string) => invoke<void>("select_workspace", { slug }),
  projects: (workspace: string) => invoke<Project[]>("list_projects", { workspace }),
  start: (workspace: string, projectId: string | null, taskId: string | null, description: string) =>
    invoke<void>("start_timer", { workspace, projectId, taskId, description }),
  stop: () => invoke<void>("stop_timer"),
  pause: (pause: boolean) => invoke<void>("pause_timer", { pause }),
  update: (projectId: string | null, taskId: string | null, description: string) =>
    invoke<void>("update_timer", { projectId, taskId, description }),
  resolveIdle: (choice: "keep" | "discard" | "stop") => invoke<void>("resolve_idle", { choice }),
  refresh: () => invoke<void>("refresh"),
  setIdleMinutes: (minutes: number) => invoke<void>("set_idle_minutes", { minutes }),
  ackPrivacy: () => invoke<void>("ack_privacy"),
  dismissNotice: () => invoke<void>("dismiss_notice"),
  openWeb: (path: string) => invoke<void>("open_web", { path }),
  openReleases: () => invoke<void>("open_releases"),
  openScreenSettings: () => invoke<void>("open_screen_settings"),
  getAutostart: () => invoke<boolean>("get_autostart"),
  setAutostart: (enabled: boolean) => invoke<boolean>("set_autostart", { enabled }),
  checkUpdate: () => invoke<UpdateInfo>("check_update"),
  installUpdate: () => invoke<void>("install_update"),
  onUpdateProgress: (fn: (p: UpdateProgress) => void) => listen<UpdateProgress>("update-progress", (e) => fn(e.payload)),
};

/** Errors from Rust commands arrive as plain strings. */
export function message(err: unknown) {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}
