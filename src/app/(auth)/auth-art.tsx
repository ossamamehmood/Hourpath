"use client";
import { motion } from "motion/react";
import { useReduceMotion } from "@/lib/use-client-value";

/**
 * The auth side panel: a single route line that draws itself through three
 * work sessions and ends on the lime "now" node. Same language as the logo.
 */
export function AuthArt() {
  const reduce = useReduceMotion();
  const draw = reduce ? {} : { initial: { pathLength: 0 }, animate: { pathLength: 1 } };
  return (
    <aside aria-hidden className="relative hidden overflow-hidden bg-ink-950 lg:block" data-theme="dark">
      <div className="grain absolute inset-0 opacity-60" />
      <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_70%_30%,rgb(195_234_59/0.10),transparent_70%)]" />
      <svg viewBox="0 0 600 800" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f5f5f0" stopOpacity="0" />
            <stop offset=".25" stopColor="#f5f5f0" stopOpacity=".55" />
            <stop offset="1" stopColor="#f5f5f0" stopOpacity=".9" />
          </linearGradient>
        </defs>
        {/* hour grid */}
        {Array.from({ length: 9 }).map((_, i) => (
          <line key={i} x1="0" x2="600" y1={80 + i * 80} y2={80 + i * 80} stroke="#f5f5f0" strokeOpacity=".05" />
        ))}
        <motion.path
          d="M120 -20 V250 C120 330 190 360 260 360 H330 C400 360 440 400 440 470 V520 C440 590 390 620 330 620 H250"
          fill="none"
          stroke="url(#fade)"
          strokeWidth="3"
          strokeLinecap="round"
          {...draw}
          transition={{ duration: 2.4, ease: [0.16, 1, 0.3, 1] }}
        />
        {[
          { x: 260, y: 360, label: "Brand system", t: "2h 10m" },
          { x: 440, y: 470, label: "Client review", t: "45m" },
        ].map((s, i) => (
          <motion.g
            key={s.label}
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.9 + i * 0.5, duration: 0.6 }}
          >
            <circle cx={s.x} cy={s.y} r="5" fill="#0b0c0a" stroke="#f5f5f0" strokeOpacity=".7" strokeWidth="2" />
            <text x={s.x + 18} y={s.y - 4} fill="#f5f5f0" fillOpacity=".85" fontSize="15" fontFamily="var(--font-geist-sans)">
              {s.label}
            </text>
            <text x={s.x + 18} y={s.y + 16} fill="#f5f5f0" fillOpacity=".45" fontSize="13" fontFamily="var(--font-geist-mono)">
              {s.t}
            </text>
          </motion.g>
        ))}
        <motion.circle
          cx="220"
          cy="620"
          r="11"
          fill="#c3ea3b"
          initial={reduce ? false : { scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 2.1, type: "spring", stiffness: 260, damping: 16 }}
        />
      </svg>
      <div className="absolute bottom-12 left-12 right-12">
        <p className="font-display text-[40px] font-semibold leading-[1.02] text-[#f2f2ec]">
          Every hour
          <br />
          has a path.
        </p>
        <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#b9bab0]">
          Track it once. See it everywhere: timesheets, budgets, and the report your client actually reads.
        </p>
      </div>
    </aside>
  );
}
