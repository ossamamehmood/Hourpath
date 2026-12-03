"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useReduceMotion } from "@/lib/use-client-value";
import { CircleDollarSign, Pause, Play, Square, WifiOff } from "lucide-react";
import { clock } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Select } from "@/components/ui/field";
import { ProjectPicker } from "./project-picker";
import { elapsed, useTick, useTimerController } from "./use-timer";
import type { ProjectOption, RunningDTO, TaskOption } from "./types";

type Props = {
  slug: string;
  running: RunningDTO | null;
  serverNow: number;
  projects: ProjectOption[];
  tasks: TaskOption[];
  /** A timer running in a different workspace. */
  elsewhere?: { workspaceSlug: string } | null;
};

export function TimerBar({ slug, running: initial, serverNow, projects, tasks, elsewhere }: Props) {
  const t = useTimerController(slug, initial, serverNow);
  const reduce = useReduceMotion();
  const r = t.running;
  const isRunning = Boolean(r);
  const paused = Boolean(r?.pauseStartedAt);
  useTick(isRunning && !paused);

  const [description, setDescription] = useState(r?.description ?? "");
  const [projectId, setProjectId] = useState<string | null>(r?.projectId ?? null);
  const [taskId, setTaskId] = useState<string | null>(r?.taskId ?? null);
  const [billable, setBillable] = useState<boolean>(r?.billable ?? true);
  const descRef = useRef<HTMLInputElement>(null);

  // Keep fields in sync when the server state changes (another tab, refresh).
  const sig = r && r.id !== "pending" ? `${r.id}|${r.description}|${r.projectId}|${r.taskId}|${r.billable}` : null;
  const [prevSig, setPrevSig] = useState(sig);
  if (sig !== prevSig) {
    setPrevSig(sig);
    if (r && sig) {
      setDescription(r.description);
      setProjectId(r.projectId);
      setTaskId(r.taskId);
      setBillable(r.billable);
    }
  }

  const projectTasks = useMemo(() => tasks.filter((x) => x.projectId === projectId && x.status === "open"), [tasks, projectId]);
  const project = projects.find((p) => p.id === projectId) ?? null;
  const seconds = elapsed(r, t.skew.current);

  const onProject = (p: ProjectOption | null) => {
    setProjectId(p?.id ?? null);
    setTaskId(null);
    const b = p ? p.billable : billable;
    setBillable(b);
    if (isRunning) void t.update({ projectId: p?.id, taskId: undefined, description, billable: b });
  };

  const start = () => {
    void t.start({ projectId: projectId ?? undefined, taskId: taskId ?? undefined, description, billable, projectName: project?.name, projectColor: project?.color }, Boolean(elsewhere));
  };
  const stop = async () => {
    const ok = await t.stop();
    if (ok) {
      setDescription("");
      setTaskId(null);
    }
  };

  // Keyboard: Enter in the description starts; Ctrl/Cmd+. toggles.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === ".") {
        e.preventDefault();
        if (isRunning) void stop();
        else start();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <section
      aria-label="Timer"
      className={cn(
        "relative overflow-hidden rounded-[1.25rem] border bg-raised shadow-2 transition-[border-color,box-shadow] duration-500",
        isRunning
          ? paused
            ? "border-[color-mix(in_oklab,var(--amber-500)_45%,transparent)]"
            : "timer-live border-[color-mix(in_oklab,var(--signal-500)_60%,transparent)]"
          : "border-line",
      )}
    >
      {/* The route line: fills as the hour progresses. */}
      <div className="absolute inset-x-0 top-0 h-[3px] bg-sunken" aria-hidden>
        <motion.div
          className="h-full origin-left"
          style={{ background: paused ? "var(--amber-500)" : "linear-gradient(90deg, var(--signal-600), var(--signal-300))" }}
          animate={{ scaleX: isRunning ? (seconds % 3600) / 3600 || 0.002 : 0 }}
          transition={reduce ? { duration: 0 } : { duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>
      <div className="flex flex-col gap-3 p-3 md:flex-row md:items-center md:gap-2 md:p-2.5 md:pl-4">
        <input
          ref={descRef}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => {
            if (isRunning && r && description !== r.description) void t.update({ projectId: projectId ?? undefined, taskId: taskId ?? undefined, description, billable });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (isRunning) descRef.current?.blur();
              else start();
            }
          }}
          maxLength={2000}
          placeholder={isRunning ? "Add a note about this work" : "What are you working on?"}
          aria-label="Description"
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-subtle md:h-10"
        />
        <div className="flex flex-wrap items-center gap-2">
          <ProjectPicker projects={projects} value={projectId} onChange={onProject} compact className="w-full min-w-[180px] sm:w-56" />
          {projectTasks.length > 0 && (
            <Select
              aria-label="Task"
              value={taskId ?? ""}
              onChange={(e) => {
                const v = e.target.value || null;
                setTaskId(v);
                if (isRunning) void t.update({ projectId: projectId ?? undefined, taskId: v ?? undefined, description, billable });
              }}
              className="h-10 w-44 border-transparent bg-transparent shadow-none hover:bg-sunken"
            >
              <option value="">No task</option>
              {projectTasks.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </Select>
          )}
          <button
            type="button"
            aria-pressed={billable}
            title={billable ? "Billable" : "Not billable"}
            aria-label="Billable"
            onClick={() => {
              setBillable(!billable);
              if (isRunning) void t.update({ projectId: projectId ?? undefined, taskId: taskId ?? undefined, description, billable: !billable });
            }}
            className={cn(
              "grid h-10 w-10 place-items-center rounded-[10px] transition-colors",
              billable ? "bg-accent-soft text-accent-text" : "text-subtle hover:bg-sunken",
            )}
          >
            <CircleDollarSign className="h-[18px] w-[18px]" />
          </button>
          <div className="ml-auto flex items-center gap-2 md:ml-2">
            <div className="flex min-w-[118px] items-center justify-end gap-2" aria-live="off">
              {t.offline && (
                <span className="flex items-center gap-1 text-xs text-warning" title="Offline. Your action is saved and will sync when you're back online.">
                  <WifiOff className="h-3.5 w-3.5" /> Syncing
                </span>
              )}
              {isRunning && !paused && <span className="live-dot" aria-hidden />}
              {/* A live clock: the server and the browser render it a moment apart. */}
              <span suppressHydrationWarning className={cn("font-mono tabular text-[22px] font-medium tracking-tight", !isRunning && "text-subtle", paused && "text-warning")}>
                {clock(seconds)}
              </span>
            </div>
            <AnimatePresence initial={false}>
              {isRunning && (
                <motion.button
                  key="pause"
                  initial={reduce ? false : { opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  type="button"
                  onClick={() => void (paused ? t.resume() : t.pause())}
                  disabled={t.busy || r?.id === "pending"}
                  className="grid h-11 w-11 place-items-center rounded-xl border border-line-strong bg-raised text-fg transition hover:bg-sunken disabled:opacity-50"
                  aria-label={paused ? "Resume timer" : "Pause timer"}
                  title={paused ? "Resume" : "Pause"}
                >
                  {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                </motion.button>
              )}
            </AnimatePresence>
            <button
              type="button"
              onClick={() => (isRunning ? void stop() : start())}
              disabled={t.busy && !isRunning}
              className={cn(
                "group relative flex h-11 min-w-[104px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all active:scale-[0.97]",
                isRunning
                  ? "bg-fg text-bg hover:brightness-110"
                  : "btn-shine bg-[linear-gradient(180deg,var(--signal-400),var(--signal-500))] text-accent-fg shadow-[inset_0_1px_0_rgb(255_255_255/0.45),0_10px_24px_-12px_rgb(159_196_29/0.95)] hover:-translate-y-px",
              )}
              aria-label={isRunning ? "Stop timer" : "Start timer"}
            >
              {isRunning ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
              {isRunning ? "Stop" : elsewhere ? "Switch here" : "Start"}
            </button>
          </div>
        </div>
      </div>
      {elsewhere && !isRunning && (
        <p className="border-t border-line bg-sunken px-4 py-2 text-xs text-muted">
          A timer is running in another workspace. Starting here will stop that one first.
        </p>
      )}
    </section>
  );
}
