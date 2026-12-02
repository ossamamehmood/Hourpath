"use client";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { useReduceMotion } from "@/lib/use-client-value";
import { dayLabel, duration, hours } from "@/lib/format";
import { cn } from "@/lib/cn";

type Day = { day: string; seconds: number; billable_seconds: number };

function niceMax(v: number) {
  const h = v / 3600;
  if (h <= 1) return 3600;
  const steps = [2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 60, 80, 100, 120, 160, 200, 300, 400, 500];
  const target = steps.find((s) => s >= h) ?? Math.ceil(h / 100) * 100;
  return target * 3600;
}

/**
 * Daily hours, stacked billable (lime) over non-billable (neutral).
 * Answers: "how much did we work each day, and how much of it can we bill?"
 */
export function DailyBars({ data, height = 180, today }: { data: Day[]; height?: number; today?: string }) {
  const reduce = useReduceMotion();
  const [hover, setHover] = useState<number | null>(null);
  const max = useMemo(() => niceMax(Math.max(...data.map((d) => d.seconds), 0)), [data]);
  const ticks = [0, 0.5, 1].map((f) => f * max);
  const totals = data.reduce((a, d) => ({ s: a.s + d.seconds, b: a.b + d.billable_seconds }), { s: 0, b: 0 });

  return (
    <figure className="m-0">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted" aria-hidden>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: "var(--chart-billable)" }} /> Billable</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: "var(--chart-nonbillable)" }} /> Non-billable</span>
      </div>
      <div className="relative grid grid-cols-[34px_1fr] gap-2">
        <div className="relative" style={{ height }} aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2 font-mono text-[10.5px] text-subtle" style={{ top: `${(1 - t / max) * 100}%` }}>
              {hours(t, 0)}h
            </span>
          ))}
        </div>
        <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t" style={{ top: `${(1 - t / max) * 100}%`, borderColor: "var(--chart-grid)" }} aria-hidden />
          ))}
          <div className="absolute inset-0 flex items-end gap-[clamp(3px,1vw,10px)]" role="list" aria-label="Hours per day">
            {data.map((d, i) => {
              const nb = d.seconds - d.billable_seconds;
              const hB = (d.billable_seconds / max) * height;
              const hN = (nb / max) * height;
              const gap = hB > 0 && hN > 0 ? 2 : 0;
              return (
                <div
                  key={d.day}
                  role="listitem"
                  tabIndex={0}
                  aria-label={`${dayLabel(d.day)}: ${duration(d.seconds)} total, ${duration(d.billable_seconds)} billable`}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className="relative flex h-full flex-1 cursor-default flex-col justify-end outline-none"
                >
                  {/* Hit target spans the full column; the mark stays thin. */}
                  <div className={cn("absolute inset-x-[-4px] inset-y-0 rounded-md transition-colors", hover === i && "bg-[var(--chart-grid)]")} />
                  <motion.div
                    className="relative mx-auto flex w-full max-w-[28px] flex-col justify-end"
                    initial={reduce ? false : { scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    style={{ transformOrigin: "bottom" }}
                    transition={{ duration: 0.7, delay: reduce ? 0 : i * 0.03, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {hN > 0 && <div style={{ height: Math.max(hN, 2), background: "var(--chart-nonbillable)", marginBottom: gap }} className={cn("rounded-t-[4px]", hB === 0 && "rounded-b-none")} />}
                    {hB > 0 && <div style={{ height: Math.max(hB, 2), background: "var(--chart-billable)" }} className={cn(hN === 0 && "rounded-t-[4px]")} />}
                  </motion.div>
                </div>
              );
            })}
          </div>
          {hover !== null && data[hover] && (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border border-line bg-raised px-3 py-2 text-xs shadow-3"
              style={{ left: `${((hover + 0.5) / data.length) * 100}%`, bottom: `calc(${Math.min(92, (data[hover].seconds / max) * 100)}% + 10px)` }}
              role="tooltip"
            >
              <p className="font-medium">{dayLabel(data[hover].day, { weekday: "long", month: "short", day: "numeric" })}</p>
              <p className="mt-1 flex justify-between gap-6 text-muted">Total <span className="tabular text-fg">{duration(data[hover].seconds)}</span></p>
              <p className="flex justify-between gap-6 text-muted">Billable <span className="tabular text-fg">{duration(data[hover].billable_seconds)}</span></p>
            </div>
          )}
        </div>
        <div />
        <div className="flex gap-[clamp(3px,1vw,10px)]" aria-hidden>
          {data.map((d, i) => (
            <span
              key={d.day}
              className={cn(
                "flex-1 text-center font-mono text-[10.5px]",
                d.day === today ? "font-semibold text-fg" : "text-subtle",
                data.length > 10 && i % 2 === 1 && d.day !== today && "invisible sm:visible",
              )}
            >
              {dayLabel(d.day, data.length > 7 ? { day: "numeric" } : { weekday: "short" })}
            </span>
          ))}
        </div>
      </div>
      <figcaption className="sr-only">
        {duration(totals.s)} tracked across {data.length} days, {duration(totals.b)} billable.
      </figcaption>
      <details className="mt-3 text-xs text-muted">
        <summary className="cursor-pointer select-none hover:text-fg">Show as table</summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr className="text-subtle">
              <th className="py-1 font-medium">Day</th>
              <th className="py-1 text-right font-medium">Total</th>
              <th className="py-1 text-right font-medium">Billable</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.day} className="border-t border-line">
                <td className="py-1">{dayLabel(d.day)}</td>
                <td className="py-1 text-right tabular">{hours(d.seconds)}h</td>
                <td className="py-1 text-right tabular">{hours(d.billable_seconds)}h</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** One horizontal bar: billable share of a total. Answers "how much of this can we invoice?" */
export function BillableSplit({ billable, total, className }: { billable: number; total: number; className?: string }) {
  const pct = total > 0 ? (billable / total) * 100 : 0;
  return (
    <div className={className}>
      <div className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={`${Math.round(pct)}% billable`}>
        {pct > 0 && <div className="h-full rounded-l-full" style={{ width: `${pct}%`, background: "var(--chart-billable)" }} />}
        {pct < 100 && <div className={cn("h-full flex-1", pct === 0 ? "rounded-full" : "rounded-r-full")} style={{ background: "var(--chart-nonbillable)" }} />}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted">
        <span>
          <span className="tabular text-fg">{duration(billable)}</span> billable
        </span>
        <span>
          <span className="tabular text-fg">{duration(Math.max(0, total - billable))}</span> non-billable
        </span>
      </div>
    </div>
  );
}
