"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { useReduceMotion } from "@/lib/use-client-value";
import { Square } from "lucide-react";
import { clock } from "@/lib/format";

const EASE = [0.16, 1, 0.3, 1] as const;

/** Today, as a strip of work sessions, the way the timesheet will record them. */
const SESSIONS = [
  { from: 9.0, to: 10.4, color: "var(--chart-2)", label: "Acme · Discovery call notes" },
  { from: 10.5, to: 12.1, color: "var(--chart-1)", label: "Acme · Homepage wireframes" },
  { from: 13.0, to: 13.6, color: "var(--ink-400)", label: "Internal · Hiring" },
  { from: 13.7, to: 15.0, color: "var(--chart-3)", label: "Northwind · Brand system" },
];

function Words({ text, delay = 0 }: { text: string; delay?: number }) {
  const reduce = useReduceMotion();
  return (
    <span className="block">
      {text.split(" ").map((w, i) => (
        <span key={i} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
          <motion.span
            className="inline-block"
            initial={reduce ? false : { y: "105%" }}
            animate={{ y: "0%" }}
            transition={{ duration: 1.05, ease: EASE, delay: delay + i * 0.07 }}
          >
            {w}
            {" "}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

function LiveClock({ start }: { start: number }) {
  const [s, setS] = useState(start);
  useEffect(() => {
    const t = setInterval(() => setS((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return <>{clock(s)}</>;
}

export function Hero() {
  const reduce = useReduceMotion();
  const card = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-1, 1], [4, -4]), { stiffness: 120, damping: 20 });
  const ry = useSpring(useTransform(mx, [-1, 1], [-6, 6]), { stiffness: 120, damping: 20 });

  return (
    <section className="relative overflow-hidden" aria-labelledby="hero-title">
      <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-14 px-5 pb-20 pt-32 sm:px-8 md:pl-[104px] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-end lg:gap-10 lg:pb-28 lg:pt-44">
        <div>
          <motion.p
            className="mb-6 font-mono text-[13px] tabular text-subtle"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.1 }}
          >
            Monday, 08:58
          </motion.p>
          <h1 id="hero-title" className="font-display text-[clamp(3.4rem,9.5vw,8.6rem)] font-[620] leading-[0.9] tracking-[-0.055em]">
            <Words text="Every hour" delay={0.15} />
            <Words text="has a path." delay={0.35} />
          </h1>
          <motion.div initial={reduce ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: EASE, delay: 0.8 }}>
            <p className="mt-8 max-w-[34rem] text-[clamp(1.05rem,1.4vw,1.2rem)] leading-relaxed text-muted">
              HourPath is time tracking for agencies and studios. Start a timer, pick the client, and every hour lands in the right timesheet, budget and client report.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link href="/signup" className="inline-flex h-12 items-center gap-2 rounded-xl bg-fg px-6 text-[15px] font-medium text-bg transition hover:opacity-90 active:scale-[0.98]">
                Start tracking free
              </Link>
              <a href="#day" className="inline-flex h-12 items-center rounded-xl px-4 text-[15px] font-medium text-fg underline decoration-line-strong underline-offset-[6px] transition hover:decoration-fg">
                Follow a day in HourPath
              </a>
            </div>
            <p className="mt-5 text-[13px] text-subtle">Free during early access. No card. Works in your browser, with optional apps for Windows and Mac.</p>
          </motion.div>
        </div>

        {/* A real piece of the product: the running timer and today's route. */}
        <motion.div
          ref={card}
          initial={reduce ? false : { opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.2, ease: EASE, delay: 0.55 }}
          onPointerMove={(e) => {
            if (reduce || e.pointerType !== "mouse" || !card.current) return;
            const r = card.current.getBoundingClientRect();
            mx.set(((e.clientX - r.left) / r.width) * 2 - 1);
            my.set(((e.clientY - r.top) / r.height) * 2 - 1);
          }}
          onPointerLeave={() => {
            mx.set(0);
            my.set(0);
          }}
          style={{ perspective: 1200 }}
          className="relative"
          aria-label="Preview of the HourPath timer"
          role="img"
        >
          <motion.div style={reduce ? undefined : { rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }} className="relative">
            <div className="relative rounded-[22px] border border-line bg-raised p-2 shadow-[0_40px_80px_-40px_rgb(11_12_10/0.45),0_2px_0_rgb(11_12_10/0.04)]">
              <div className="rounded-[16px] border border-[color-mix(in_oklab,var(--signal-500)_55%,transparent)] bg-raised">
                <div className="h-[3px] overflow-hidden rounded-t-[16px] bg-sunken">
                  <motion.div
                    className="h-full origin-left bg-[var(--signal-500)]"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 0.21 }}
                    transition={{ duration: 2.4, ease: EASE, delay: 1.2 }}
                  />
                </div>
                <div className="flex items-center gap-3 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px]">Homepage wireframes</p>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] text-muted">
                      <span className="h-2 w-2 rounded-full" style={{ background: "var(--chart-1)" }} /> Website redesign · Acme
                    </p>
                  </div>
                  <span className="live-dot" />
                  <span className="font-mono text-[22px] tabular tracking-tight">
                    <LiveClock start={1 * 3600 + 12 * 60 + 3} />
                  </span>
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-fg text-bg">
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </span>
                </div>
              </div>
              <div className="px-4 pb-4 pt-5">
                <div className="mb-2 flex justify-between font-mono text-[11px] tabular text-subtle">
                  <span>09:00</span>
                  <span>12:00</span>
                  <span>15:00</span>
                  <span>18:00</span>
                </div>
                <div className="relative h-9 rounded-lg bg-sunken">
                  {SESSIONS.map((s, i) => (
                    <motion.span
                      key={s.label}
                      title={s.label}
                      className="absolute inset-y-1.5 origin-left rounded-[5px]"
                      style={{ left: `${((s.from - 9) / 9) * 100}%`, width: `${((s.to - s.from) / 9) * 100}%`, background: s.color }}
                      initial={reduce ? false : { scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.7, ease: EASE, delay: 1.3 + i * 0.12 }}
                    />
                  ))}
                  <motion.span
                    className="absolute -top-1.5 bottom-[-6px] w-[2px] rounded bg-fg"
                    style={{ left: `${((15.2 - 9) / 9) * 100}%` }}
                    initial={reduce ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 1.9 }}
                  />
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-[13px]">
                  {[
                    ["Today", "5h 48m"],
                    ["Billable", "86%"],
                    ["Acme budget", "62% used"],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-line px-3 py-2">
                      <dt className="text-subtle">{k}</dt>
                      <dd className="mt-0.5 font-medium tabular">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
