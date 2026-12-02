"use client";
import { useEffect, useRef, useState } from "react";
import { animate, motion, useInView } from "motion/react";
import { useReduceMotion } from "@/lib/use-client-value";
import { Check, Copy, KeyRound, Link2 } from "lucide-react";
import { cn } from "@/lib/cn";

const EASE = [0.16, 1, 0.3, 1] as const;

/* ------------------------------------------------------------------------- */
/* 11:40 — one person's day, split across project lanes                       */
/* ------------------------------------------------------------------------- */

const LANES = [
  {
    name: "Acme · Website redesign",
    color: "var(--chart-1)",
    blocks: [
      [0, 1.4],
      [1.5, 3.1],
    ],
    budget: 40,
    used: 24.8,
  },
  {
    name: "Northwind · Brand system",
    color: "var(--chart-3)",
    blocks: [
      [4.7, 6.0],
      [6.4, 7.6],
    ],
    budget: 60,
    used: 54.1,
  },
  { name: "Studio · Internal", color: "var(--ink-400)", blocks: [[4.0, 4.6]], budget: null, used: 6.5 },
];

export function Lanes() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-20% 0px" });
  const reduce = useReduceMotion();
  const play = inView || reduce;
  return (
    <div ref={ref} className="rounded-[22px] border border-line bg-raised p-5 shadow-[0_30px_60px_-36px_rgb(11_12_10/0.35)] sm:p-6">
      <div className="mb-3 flex justify-between pl-0 font-mono text-[11px] tabular text-subtle sm:pl-[38%]">
        {["09", "11", "13", "15", "17"].map((h) => (
          <span key={h}>{h}:00</span>
        ))}
      </div>
      <ul className="grid gap-4">
        {LANES.map((l, li) => {
          const pct = l.budget ? l.used / l.budget : null;
          return (
            <li key={l.name} className="grid items-center gap-2 sm:grid-cols-[38%_1fr]">
              <div className="min-w-0 pr-4">
                <p className="flex items-center gap-2 truncate text-[14px] font-medium">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: l.color }} />
                  {l.name}
                </p>
                <p className={cn("mt-0.5 text-[12.5px] tabular", pct && pct > 0.85 ? "text-warning" : "text-muted")}>
                  {l.budget ? `${l.used}h of ${l.budget}h budget` : `${l.used}h this month, no budget`}
                </p>
              </div>
              <div className="relative h-8 rounded-lg bg-sunken">
                {l.blocks.map(([a, b], bi) => (
                  <motion.span
                    key={bi}
                    className="absolute inset-y-1.5 origin-left rounded-[5px]"
                    style={{ left: `${(a / 8) * 100}%`, width: `${((b - a) / 8) * 100}%`, background: l.color }}
                    initial={{ scaleX: 0 }}
                    animate={play ? { scaleX: 1 } : {}}
                    transition={{ duration: 0.6, ease: EASE, delay: reduce ? 0 : 0.25 + (a / 8) * 1.4 + li * 0.02 }}
                  />
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-5 border-t border-line pt-4 text-[13px] text-muted">
        Switching projects stops one entry and starts the next in the same second. No gaps, no overlaps, and the database enforces it.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* 14:15 — who's on what                                                      */
/* ------------------------------------------------------------------------- */

const TEAM = [
  { name: "Sana Malik", role: "Design lead", now: "Northwind · Brand system", week: 26.5, live: true },
  { name: "Leo Varga", role: "Developer", now: "Acme · Website redesign", week: 31.2, live: true },
  { name: "Ines Okafor", role: "Project manager", now: "Paused for lunch", week: 22.0, live: false, paused: true },
  { name: "Tom Becker", role: "Freelance copywriter", now: "Last tracked 2h ago", week: 9.5, live: false },
];

export function TeamNow() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-15% 0px" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [inView]);
  return (
    <div ref={ref} className="overflow-hidden rounded-[22px] border border-line bg-raised shadow-[0_30px_60px_-36px_rgb(11_12_10/0.35)]">
      <ul className="divide-y divide-[var(--line)]">
        {TEAM.map((p, i) => {
          const initials = p.name
            .split(" ")
            .map((x) => x[0])
            .join("");
          const secs = p.live ? 600 + i * 1350 + tick : 0;
          return (
            <li key={p.name} className="flex items-center gap-4 px-5 py-4">
              <span
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[13px] font-medium text-[var(--ink-950)]"
                style={{ background: ["var(--signal-300)", "#bcd5ff", "#f7d79a", "#dcc6f7"][i] }}
              >
                {initials}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-medium">
                  {p.name} <span className="font-normal text-subtle">{p.role}</span>
                </p>
                <p className={cn("truncate text-[13px]", p.live ? "text-accent-text" : p.paused ? "text-warning" : "text-muted")}>{p.now}</p>
              </div>
              {p.live && (
                <span className="hidden font-mono text-[13px] tabular text-muted sm:block">
                  {Math.floor(secs / 3600)}:{String(Math.floor((secs % 3600) / 60)).padStart(2, "0")}:{String(secs % 60).padStart(2, "0")}
                </span>
              )}
              {p.live ? (
                <span className="live-dot" aria-label="Tracking now" />
              ) : (
                <span className={cn("h-2 w-2 rounded-full", p.paused ? "bg-[var(--amber-500)]" : "bg-line-strong")} />
              )}
              <span className="w-16 text-right text-[13px] tabular text-muted">{p.week}h</span>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-line bg-sunken px-5 py-3 text-[12.5px] text-muted">
        Managers see what people choose to track. Never what they type or browse.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Friday 16:00 — the week, reviewed                                         */
/* ------------------------------------------------------------------------- */

const WEEK = [
  { p: "Website redesign", c: "var(--chart-1)", d: [3.2, 4.5, 2.0, 5.1, 3.0], billable: true },
  { p: "Brand system", c: "var(--chart-3)", d: [2.5, 1.0, 3.4, 0.5, 2.1], billable: true },
  { p: "Studio admin", c: "var(--ink-400)", d: [1.0, 0.8, 1.2, 1.0, 1.5], billable: false },
];

function CountUp({ to, decimals = 1, run }: { to: number; decimals?: number; run: boolean }) {
  const [v, setV] = useState(0);
  const reduce = useReduceMotion();
  useEffect(() => {
    if (!run || reduce) return;
    const c = animate(0, to, { duration: 1.4, ease: EASE, onUpdate: setV });
    return () => c.stop();
  }, [run, to, reduce]);
  return <>{(reduce ? to : v).toFixed(decimals)}</>;
}

export function WeekReview() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-20% 0px" });
  const [state, setState] = useState<"submitted" | "approved">("submitted");
  const total = WEEK.reduce((s, r) => s + r.d.reduce((a, b) => a + b, 0), 0);
  const billable = WEEK.filter((r) => r.billable).reduce((s, r) => s + r.d.reduce((a, b) => a + b, 0), 0);
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  return (
    <div ref={ref} className="overflow-hidden rounded-[22px] border border-line bg-raised shadow-[0_30px_60px_-36px_rgb(11_12_10/0.35)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <p className="text-[15px] font-medium">Leo Varga, week 49</p>
          <p className="text-[13px] text-muted">
            <span className="tabular text-fg">
              <CountUp to={total} run={inView} />h
            </span>{" "}
            tracked ·{" "}
            <span className="tabular">
              <CountUp to={(billable / total) * 100} decimals={0} run={inView} />%
            </span>{" "}
            billable
          </p>
        </div>
        <button
          onClick={() => setState((s) => (s === "submitted" ? "approved" : "submitted"))}
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-[10px] px-3.5 text-[13px] font-medium transition",
            state === "approved" ? "bg-accent-soft text-accent-text" : "bg-fg text-bg hover:opacity-90",
          )}
        >
          {state === "approved" ? <Check className="h-4 w-4" /> : null}
          {state === "approved" ? "Approved and locked" : "Approve week"}
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-[13.5px]">
          <thead>
            <tr className="text-left text-[12px] text-subtle">
              <th className="px-5 py-2.5 font-medium">Project</th>
              {days.map((d) => (
                <th key={d} className="px-2 py-2.5 text-center font-medium">
                  {d}
                </th>
              ))}
              <th className="px-5 py-2.5 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((r, ri) => (
              <tr key={r.p} className="border-t border-line">
                <td className="px-5 py-3">
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.c }} />
                    {r.p}
                  </span>
                </td>
                {r.d.map((h, i) => (
                  <td key={i} className="px-2 py-3 text-center">
                    <motion.span
                      className="inline-block tabular"
                      initial={{ opacity: 0, y: 6 }}
                      animate={inView ? { opacity: 1, y: 0 } : {}}
                      transition={{ duration: 0.4, delay: 0.2 + i * 0.06 + ri * 0.12 }}
                    >
                      {h.toFixed(1)}
                    </motion.span>
                  </td>
                ))}
                <td className="px-5 py-3 text-right font-medium tabular">{r.d.reduce((a, b) => a + b, 0).toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-[2px] border-t border-line px-5 py-4">
        <motion.div
          className="h-2.5 origin-left rounded-l-full"
          style={{ width: `${(billable / total) * 100}%`, background: "var(--chart-billable)" }}
          initial={{ scaleX: 0 }}
          animate={inView ? { scaleX: 1 } : {}}
          transition={{ duration: 1, ease: EASE, delay: 0.4 }}
        />
        <motion.div
          className="h-2.5 flex-1 origin-left rounded-r-full"
          style={{ background: "var(--chart-nonbillable)" }}
          initial={{ scaleX: 0 }}
          animate={inView ? { scaleX: 1 } : {}}
          transition={{ duration: 0.6, ease: EASE, delay: 1.2 }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Friday 16:30 — the client link                                             */
/* ------------------------------------------------------------------------- */

function Toggle({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2 text-[14px]">
      {label}
      <span className="relative inline-flex">
        <input type="checkbox" className="peer sr-only" checked={on} onChange={(e) => set(e.target.checked)} />
        <span className="h-6 w-10 rounded-full border border-line-strong bg-sunken transition peer-checked:border-transparent peer-checked:bg-[var(--signal-500)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)]" />
        <span className="absolute left-[3px] top-[3px] h-[18px] w-[18px] rounded-full bg-[var(--ink-50)] shadow transition-transform peer-checked:translate-x-4" />
      </span>
    </label>
  );
}

export function ShareDemo() {
  const [names, setNames] = useState(true);
  const [notes, setNotes] = useState(true);
  const [amounts, setAmounts] = useState(false);
  const [copied, setCopied] = useState(false);
  const rows = [
    ["Dec 1", "Sana M.", "Homepage wireframes", 3.2],
    ["Dec 2", "Leo V.", "Navigation build", 4.5],
    ["Dec 3", "Sana M.", "Review with Acme", 1.0],
    ["Dec 4", "Leo V.", "CMS templates", 5.1],
  ] as const;
  const total = rows.reduce((s, r) => s + r[3], 0);
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <div className="rounded-[22px] border border-line bg-raised p-5">
        <p className="flex items-center gap-2 text-[15px] font-medium">
          <Link2 className="h-4 w-4" /> Link for Acme
        </p>
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-line bg-sunken py-1 pl-3 pr-1">
          <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-muted">hourpath.vercel.app/r/kT9vQ2…mX4w</span>
          <button
            onClick={() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1400);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-raised px-2.5 text-[12.5px] shadow-1"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <div className="mt-4 divide-y divide-[var(--line)]">
          <Toggle on={names} set={setNames} label="Show who did the work" />
          <Toggle on={notes} set={setNotes} label="Show what they did" />
          <Toggle on={amounts} set={setAmounts} label="Show amounts" />
        </div>
        <p className="mt-4 flex items-center gap-2 text-[12.5px] text-muted">
          <KeyRound className="h-3.5 w-3.5" /> Password set · expires in 30 days · revoke any time
        </p>
      </div>
      <div
        className="overflow-hidden rounded-[22px] border border-line bg-[var(--ink-50)] text-[var(--ink-950)] shadow-[0_40px_80px_-40px_rgb(0_0_0/0.6)]"
        data-theme="light"
      >
        <div className="flex items-center gap-1.5 border-b border-[rgb(11_12_10/0.08)] px-4 py-2.5">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-2.5 w-2.5 rounded-full bg-[rgb(11_12_10/0.12)]" />
          ))}
          <span className="ml-3 text-[12px] text-[var(--ink-500)]">What Acme sees</span>
        </div>
        <div className="p-5">
          <p className="text-[12.5px] text-[var(--ink-500)]">Studio Rivet for Acme</p>
          <p className="mt-1 font-display text-[26px] font-semibold leading-tight tracking-[-0.03em]">December, week 1</p>
          <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[rgb(11_12_10/0.08)] bg-[rgb(11_12_10/0.08)]">
            <div className="bg-white p-3">
              <p className="text-[12px] text-[var(--ink-500)]">Total time</p>
              <p className="font-display text-[22px] font-semibold tabular">{total.toFixed(1)}h</p>
            </div>
            <div className="bg-white p-3">
              <p className="text-[12px] text-[var(--ink-500)]">{amounts ? "Billable amount" : "Billable"}</p>
              <p className="font-display text-[22px] font-semibold tabular">{amounts ? `$${(total * 120).toLocaleString()}` : "100%"}</p>
            </div>
          </div>
          <table className="mt-4 w-full text-[13px]">
            <tbody>
              {rows.map((r) => (
                <tr key={r[0]} className="border-t border-[rgb(11_12_10/0.08)]">
                  <td className="py-2 pr-3 text-[var(--ink-500)]">{r[0]}</td>
                  {names && <td className="py-2 pr-3">{r[1]}</td>}
                  <td className="py-2 pr-3">{notes ? r[2] : "Website redesign"}</td>
                  <td className="py-2 text-right tabular">{r[3].toFixed(1)}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
