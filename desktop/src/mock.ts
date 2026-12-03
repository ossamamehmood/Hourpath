/**
 * A pretend backend for design previews and UI tests in a normal browser
 * (`npm run dev`, then /?screen=main). The desktop app never loads this.
 */
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import type { Project, View } from "./ipc";

const policy = { screenshots: true, screenshotIntervalMin: 10, activity: true, apps: true, windowTitles: false };
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

function base(): View {
  return {
    phase: "ready",
    platform: "windows",
    version: "1.1.0",
    server: "https://hourpath.vercel.app",
    user: { id: "u1", name: "Maya Chen", email: "maya@northwind.studio" },
    workspaces: [
      { id: "w1", slug: "northwind", name: "Northwind Studio", role: "owner", canTrack: true, policy },
      { id: "w2", slug: "side-projects", name: "Side projects", role: "member", canTrack: true, policy: { ...policy, screenshots: false, apps: false } },
    ],
    workspace: "northwind",
    running: null,
    clockOffsetMs: 0,
    online: true,
    waiting: null,
    pendingShots: 0,
    pendingSlots: 0,
    lastShot: null,
    recording: policy,
    idle: null,
    idleMinutes: 10,
    seenPrivacy: true,
    notice: null,
  };
}

const running = (paused = false) => ({
  id: "e1",
  workspaceSlug: "northwind",
  projectId: "p1",
  projectName: "Harbor & Pine website",
  projectColor: "#2bb5a4",
  taskId: null,
  description: "Homepage wireframes",
  startedAt: minutesAgo(47.3),
  paused,
  pausedAt: paused ? minutesAgo(5) : null,
  pausedSeconds: 0,
});

export const SCREENS: Record<string, () => View> = {
  signin: () => ({ ...base(), phase: "signedOut", user: null, workspaces: [], workspace: null, recording: null }),
  signedout: () => ({ ...SCREENS.signin(), notice: "You were signed out. Sign in again to keep tracking." }),
  waiting: () => ({
    ...SCREENS.signin(),
    phase: "waiting",
    waiting: { userCode: "HPDX-4K7M", url: "https://hourpath.vercel.app/device?code=HPDX-4K7M", expiresAt: new Date(Date.now() + 540_000).toISOString() },
  }),
  privacy: () => ({ ...base(), seenPrivacy: false }),
  main: () => base(),
  running: () => ({ ...base(), running: running(), lastShot: minutesAgo(3) }),
  paused: () => ({ ...base(), running: running(true), lastShot: minutesAgo(8) }),
  offline: () => ({ ...base(), running: running(), online: false, pendingShots: 3, lastShot: minutesAgo(2) }),
  idle: () => ({ ...base(), running: running(), idle: { since: minutesAgo(14), minutes: 14 } }),
  timeonly: () => ({ ...base(), recording: { screenshots: false, screenshotIntervalMin: 10, activity: false, apps: false, windowTitles: false } }),
};

const projects: Project[] = [
  { id: "p1", name: "Harbor & Pine website", color: "#2bb5a4", clientName: "Harbor & Pine", billable: true, tasks: [{ id: "t1", name: "Wireframes" }, { id: "t2", name: "Design QA" }] },
  { id: "p2", name: "Brand refresh", color: "#c3ea3b", clientName: "Harbor & Pine", billable: true, tasks: [] },
  { id: "p3", name: "Q1 campaign", color: "#f2b23e", clientName: "Lumen Labs", billable: true, tasks: [] },
  { id: "p4", name: "Internal", color: "#93958b", clientName: null, billable: false, tasks: [] },
];

export function installMock(screen: string) {
  // Only the screens defined above: the name comes from the URL.
  const make = Object.hasOwn(SCREENS, screen) ? SCREENS[screen] : SCREENS.main;
  let view = make();
  mockWindows("main");
  mockIPC((cmd, args) => {
    const a = (args ?? {}) as Record<string, unknown>;
    switch (cmd) {
      case "get_state":
        return view;
      case "list_projects":
        return projects;
      case "start_timer": {
        const p = projects.find((x) => x.id === a.projectId);
        view = { ...view, running: { ...running(), startedAt: new Date().toISOString(), projectId: p?.id ?? null, projectName: p?.name ?? null, projectColor: p?.color ?? null, description: String(a.description ?? "") } };
        location.hash = "started";
        return null;
      }
      case "login_password":
        if (a.password !== "right") throw "That email and password don't match an account.";
        return null;
      case "get_autostart":
        return true;
      case "check_update":
        // Add &update=1 to the URL to preview the "update ready" banner.
        return new URLSearchParams(location.search).has("update")
          ? { current: "1.3.0", latest: "1.4.0", newer: true, url: "", automatic: true }
          : { current: "1.3.0", latest: "1.3.0", newer: false, url: "", automatic: true };
      case "install_update":
        return null;
      case "plugin:event|listen":
        return 1;
      default:
        return null;
    }
  });
}
