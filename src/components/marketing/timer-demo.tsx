"use client";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useReduceMotion } from "@/lib/use-client-value";
import { CircleDollarSign, Play, Square } from "lucide-react";
import { clock, duration } from "@/lib/format";
import { cn } from "@/lib/cn";

const PROJECTS = [
  { id: "acme", name: "Website redesign", client: "Acme", color: "var(--chart-1)", billable: true },
  { id: "nw", name: "Brand system", client: "Northwind", color: "var(--chart-3)", billable: true },
  { id: "int", name: "Studio admin", client: null, color: "var(--ink-400)", billable: false },
];

type Entry = { id: number; desc: string; project: (typeof PROJECTS)[number]; seconds: number; billable: boolean };

/**
 * A working copy of the HourPath timer, running entirely in the browser.
 * Speed is 60x so a "minute" of demo time passes every second.
 */
export function TimerDemo() {
  const reduce = useReduceMotion();
  const [desc, setDesc] = useState("Homepage wireframes");
  const [project, setProject] = useState(PROJECTS[0]);
  const [billable, setBillable] = useState(true);
  const [running, setRunning] = useState(false);
  const [secs, setSecs] = useState(0);
  const [entries, setEntries] = useState<Entry[]>([
    { id: 1, desc: "Discovery call notes", project: PROJECTS[0], seconds: 5040, billable: true },
  ]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setSecs((s) => s + 60), 1000);
    return () => clearInterval(t);
  }, [running]);

  const toggle = () => {
    if (running) {
      setEntries((e) => [{ id: Date.now(), desc: desc || "Untitled work", project, seconds: Math.max(60, secs), billable }, ...e].slice(0, 4));
      setRunning(false);
      setSecs(0);
    } else {
      setRunning(true);
    }
  };
  const total = entries.reduce((s, e) => s + e.seconds, 0) + secs;

  return (
    <div className="rounded-[22px] border border-line bg-raised p-2 shadow-[0_30px_60px_-36px_rgb(11_12_10/0.4)]">
      <div className={cn("rounded-[16px] border transition-colors duration-500", running ? "border-[color-mix(in_oklab,var(--signal-500)_60%,transparent)]" : "border-line")}>
        <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:gap-2 sm:pl-4">
          <input
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && toggle()}
            aria-label="What are you working on? (demo)"
            className="h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-subtle"
            placeholder="What are you working on?"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-pressed={billable}
              aria-label="Billable"
              onClick={() => setBillable((b) => !b)}
              className={cn("grid h-10 w-10 place-items-center rounded-[10px] transition-colors", billable ? "bg-accent-soft text-accent-text" : "text-subtle hover:bg-sunken")}
            >
              <CircleDollarSign className="h-[18px] w-[18px]" />
            </button>
            <span className={cn("ml-auto w-[96px] text-right font-mono text-[22px] tabular", !running && "text-subtle")}>{clock(secs)}</span>
            <button
              type="button"
              onClick={toggle}
              className={cn(
                "flex h-11 min-w-[100px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition active:scale-[0.97]",
                running ? "bg-fg text-bg" : "bg-[var(--signal-500)] text-[var(--ink-950)] hover:bg-[var(--signal-400)]",
              )}
            >
              {running ? <Square className="h-3.5 w-3.5 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
              {running ? "Stop" : "Start"}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 border-t border-line px-3 py-2.5" role="radiogroup" aria-label="Project (demo)">
          {PROJECTS.map((p) => (
            <button
              key={p.id}
              role="radio"
              aria-checked={project.id === p.id}
              onClick={() => {
                setProject(p);
                setBillable(p.billable);
              }}
              className={cn(
                "flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] transition",
                project.id === p.id ? "border-fg bg-bg" : "border-line text-muted hover:text-fg",
              )}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
              {p.name}
              {p.client && <span className="text-subtle">{p.client}</span>}
            </button>
          ))}
        </div>
      </div>
      <ul className="px-2 pt-2" aria-live="polite">
        <AnimatePresence initial={false}>
          {entries.map((e) => (
            <motion.li
              key={e.id}
              layout={!reduce}
              initial={reduce ? false : { opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 32 }}
              className="flex items-center gap-3 border-b border-line px-3 py-3 text-[14px] last:border-b-0"
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: e.project.color }} />
              <span className="min-w-0 flex-1 truncate">
                {e.desc}
                <span className="text-subtle"> · {e.project.name}</span>
              </span>
              {!e.billable && <span className="rounded-full border border-line-strong px-2 py-0.5 text-[11px] text-muted">Non-billable</span>}
              <span className="tabular text-muted">{duration(e.seconds)}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <p className="flex justify-between px-5 pb-3 pt-2 text-[13px] text-subtle">
        <span>Demo runs at 60× speed. Nothing is saved.</span>
        <span className="tabular">Today {duration(total)}</span>
      </p>
    </div>
  );
}
