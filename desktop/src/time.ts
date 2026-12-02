import type { Running } from "./ipc";

/** Seconds on the timer, using the server's clock. A paused timer stays at the moment it was paused. */
export function elapsedSeconds(r: Running, nowMs: number, clockOffsetMs: number) {
  const pausedAt = r.paused && r.pausedAt ? Date.parse(r.pausedAt) : NaN;
  const serverNow = Number.isNaN(pausedAt) ? nowMs + clockOffsetMs : pausedAt;
  const started = Date.parse(r.startedAt);
  if (Number.isNaN(started)) return 0;
  return Math.max(0, Math.floor((serverNow - started) / 1000) - (r.pausedSeconds ?? 0));
}

/** 1:05:09, or 5:09 under an hour. */
export function clock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

/** How far into the current 10-minute slot we are, 0 to 1. */
export function slotProgress(nowMs: number, clockOffsetMs: number) {
  const t = (nowMs + clockOffsetMs) / 1000;
  return (t % 600) / 600;
}

export function timeOfDay(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function minutesLabel(n: number) {
  return n === 1 ? "1 minute" : `${n} minutes`;
}
