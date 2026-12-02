"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { timerAction } from "@/app/app/actions";
import { useToast } from "@/components/ui/toast";
import type { RunningDTO } from "./types";

type Op = "start" | "stop" | "pause" | "resume" | "update" | "switch";
type Payload = { projectId?: string; taskId?: string; description?: string; billable?: boolean; clientRequestId?: string };
type Pending = { slug: string; op: Op; payload: Payload; tries: number };

const PENDING_KEY = "hp-timer-pending";
const channel = typeof window !== "undefined" && "BroadcastChannel" in window ? new BroadcastChannel("hp-timer") : null;

/** Elapsed worked seconds for a running entry, adjusted for server clock skew. */
export function elapsed(r: RunningDTO | null, skewMs: number, now = Date.now()) {
  if (!r) return 0;
  const serverNow = now + skewMs;
  const total = (serverNow - Date.parse(r.startedAt)) / 1000;
  const pausing = r.pauseStartedAt ? (serverNow - Date.parse(r.pauseStartedAt)) / 1000 : 0;
  return Math.max(0, total - r.pausedSeconds - pausing);
}

/** Ticks once per second, aligned to the second boundary. */
export function useTick(active: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return;
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      set((n) => n + 1);
      t = setTimeout(loop, 1000 - (Date.now() % 1000) + 5);
    };
    t = setTimeout(loop, 1000 - (Date.now() % 1000) + 5);
    return () => clearTimeout(t);
  }, [active]);
}

function isNetworkError(e: unknown) {
  return e instanceof TypeError || (e instanceof Error && /fetch|network|Failed to/i.test(e.message));
}

/**
 * Timer controller: optimistic UI over server actions, with an offline queue.
 * The server stays the source of truth; after every action the page refreshes
 * from the database, and other tabs are told to refresh too.
 */
export function useTimerController(slug: string, initial: RunningDTO | null, serverNow: number) {
  const router = useRouter();
  const { toast } = useToast();
  const [running, setRunning] = useState<RunningDTO | null>(initial);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const skew = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendRef = useRef<((p: Pending) => Promise<boolean>) | null>(null);

  // Server data wins whenever the page re-renders with fresh props.
  const [prevInitial, setPrevInitial] = useState(initial);
  if (initial !== prevInitial) {
    setPrevInitial(initial);
    setRunning(initial);
  }
  useEffect(() => {
    skew.current = serverNow - Date.now();
  }, [serverNow]);

  const send = useCallback(
    async (p: Pending): Promise<boolean> => {
      try {
        const res = await timerAction(p.slug, p.op, p.payload);
        localStorage.removeItem(PENDING_KEY);
        setOffline(false);
        if (!res.ok) {
          toast({ tone: "error", title: res.error ?? "That didn't work." });
          router.refresh();
          return false;
        }
        if (res.message) toast({ tone: "info", title: res.message });
        channel?.postMessage("changed");
        router.refresh();
        return true;
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        // Keep the operation (with its idempotency key) and retry with backoff.
        const next = { ...p, tries: p.tries + 1 };
        localStorage.setItem(PENDING_KEY, JSON.stringify(next));
        setOffline(true);
        const delay = Math.min(30_000, 1000 * 2 ** Math.min(next.tries, 5));
        if (retryTimer.current) clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(() => void sendRef.current?.(next), delay);
        return false;
      }
    },
    [router, toast],
  );

  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  // Resume an operation that was queued before a refresh or crash.
  useEffect(() => {
    const resume = setTimeout(() => {
      const raw = localStorage.getItem(PENDING_KEY);
      if (!raw) return;
      try {
        const p = JSON.parse(raw) as Pending;
        if (p.slug === slug) void send(p);
      } catch {
        localStorage.removeItem(PENDING_KEY);
      }
    }, 0);
    const onOnline = () => {
      const r = localStorage.getItem(PENDING_KEY);
      if (r) void send(JSON.parse(r) as Pending);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const onMessage = () => router.refresh();
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    channel?.addEventListener("message", onMessage);
    return () => {
      clearTimeout(resume);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      channel?.removeEventListener("message", onMessage);
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [slug, send, router]);

  const run = useCallback(
    async (op: Op, payload: Payload = {}, optimistic?: (r: RunningDTO | null) => RunningDTO | null) => {
      const before = running;
      if (optimistic) setRunning(optimistic(running));
      setBusy(true);
      const ok = await send({ slug, op, payload, tries: 0 });
      setBusy(false);
      if (!ok && !localStorage.getItem(PENDING_KEY)) setRunning(before);
      return ok;
    },
    [running, send, slug],
  );

  const nowIso = () => new Date(Date.now() + skew.current).toISOString();

  return {
    running,
    busy,
    offline,
    skew,
    start: (p: Omit<Payload, "clientRequestId"> & { projectName?: string | null; projectColor?: string | null }, switchFrom = false) =>
      run(switchFrom ? "switch" : "start", { ...p, clientRequestId: crypto.randomUUID() }, () => ({
        id: "pending",
        workspaceSlug: slug,
        startedAt: nowIso(),
        pauseStartedAt: null,
        pausedSeconds: 0,
        description: p.description ?? "",
        projectId: p.projectId ?? null,
        projectName: p.projectName ?? null,
        projectColor: p.projectColor ?? null,
        taskId: p.taskId ?? null,
        billable: p.billable ?? true,
      })),
    stop: () => run("stop", {}, () => null),
    pause: () => run("pause", {}, (r) => (r ? { ...r, pauseStartedAt: nowIso() } : r)),
    resume: () =>
      run("resume", {}, (r) =>
        r && r.pauseStartedAt
          ? { ...r, pausedSeconds: r.pausedSeconds + Math.floor((Date.now() + skew.current - Date.parse(r.pauseStartedAt)) / 1000), pauseStartedAt: null }
          : r,
      ),
    update: (p: Omit<Payload, "clientRequestId">) => run("update", p, (r) => (r ? { ...r, ...p } as RunningDTO : r)),
  };
}
