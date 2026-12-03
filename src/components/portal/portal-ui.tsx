"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { animate, motion, useInView } from "motion/react";
import { Check, MessageSquareWarning, RotateCcw } from "lucide-react";
import { dayLabel, duration, money } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { decideClientWeekAction } from "@/app/app/actions";

const EASE = [0.16, 1, 0.3, 1] as const;

/** A number that counts up from zero the first time it scrolls into view. */
export function CountUp({ value, kind, currency = "USD", className }: { value: number; kind: "duration" | "money" | "int"; currency?: string; className?: string }) {
  const fmt = useCallback(
    (v: number) => (kind === "duration" ? duration(v) : kind === "money" ? money(v, currency) : String(Math.round(v))),
    [kind, currency],
  );
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, margin: "-10% 0px" });
  // Server HTML shows the real value; the browser rewinds it to zero just before paint, then counts up.
  useLayoutEffect(() => {
    if (ref.current && value > 0 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) ref.current.textContent = fmt(0);
  }, [fmt, value]);
  useEffect(() => {
    const el = ref.current;
    if (!seen || !el) return;
    if (value <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = fmt(value);
      return;
    }
    const c = animate(0, value, { duration: 1.1, ease: EASE, onUpdate: (v) => (el.textContent = fmt(v)), onComplete: () => (el.textContent = fmt(value)) });
    return () => c.stop();
  }, [seen, value, fmt]);
  return (
    <span ref={ref} className={cn("tabular", className)}>
      {fmt(value)}
    </span>
  );
}

/** Children rise in one after another. */
export function Reveal({
  children,
  className,
  style,
  delay = 0,
  as = "div",
}: {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  delay?: number;
  as?: "div" | "li" | "section";
}) {
  const C = motion[as];
  return (
    <C
      className={className}
      style={style}
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-5% 0px" }}
      transition={{ duration: 0.6, ease: EASE, delay }}
    >
      {children}
    </C>
  );
}

/** A progress bar that grows into place. Colour carries the state, the label carries the number. */
export function GrowBar({ value, tone, label }: { value: number; tone: "lime" | "teal" | "amber" | "coral"; label: string }) {
  const pct = Math.max(2, Math.min(100, value * 100));
  const bg = {
    lime: "linear-gradient(90deg, var(--signal-600), var(--signal-400))",
    teal: "linear-gradient(90deg, var(--tide-700), var(--tide-400))",
    amber: "linear-gradient(90deg, var(--amber-700), var(--amber-500))",
    coral: "linear-gradient(90deg, var(--coral-700), var(--coral-500))",
  }[tone];
  return (
    <div className="h-2 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label={label} aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div
        className="h-full rounded-full"
        style={{ background: bg }}
        initial={{ width: 0 }}
        whileInView={{ width: `${pct}%` }}
        viewport={{ once: true }}
        transition={{ duration: 1, ease: EASE, delay: 0.15 }}
      />
    </div>
  );
}

/** Hours per day for the last two weeks, in greens. */
export function PortalBars({ data, today }: { data: { day: string; seconds: number }[]; today: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(3600, ...data.map((d) => d.seconds));
  const total = data.reduce((n, d) => n + d.seconds, 0);
  const active = hover ?? data.length - 1;
  return (
    <figure className="m-0">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <p className="text-sm text-muted">
          <span className="font-display text-2xl font-semibold tracking-tight text-fg">{duration(total)}</span> in 14 days
        </p>
        <p className="text-right text-xs text-muted" aria-live="polite">
          {data[active].day === today ? "Today" : dayLabel(data[active].day)}: <span className="tabular font-medium text-fg">{duration(data[active].seconds)}</span>
        </p>
      </div>
      <div className="flex h-36 items-end gap-[clamp(3px,1vw,8px)]" role="list" aria-label="Hours per day" onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => {
          const h = d.seconds ? Math.max(6, (d.seconds / max) * 100) : 3;
          return (
            <button
              key={d.day}
              type="button"
              role="listitem"
              aria-label={`${dayLabel(d.day)}: ${duration(d.seconds)}`}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              className="group relative flex h-full flex-1 items-end rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]"
            >
              <motion.span
                className={cn("block w-full rounded-[6px]", d.seconds ? "" : "bg-sunken")}
                style={
                  d.seconds
                    ? {
                        background:
                          i === active
                            ? "linear-gradient(180deg, var(--signal-400), var(--signal-600))"
                            : "linear-gradient(180deg, color-mix(in oklab, var(--tide-400) 75%, transparent), color-mix(in oklab, var(--tide-700) 85%, transparent))",
                      }
                    : undefined
                }
                initial={{ height: 0 }}
                whileInView={{ height: `${h}%` }}
                viewport={{ once: true }}
                transition={{ duration: 0.7, ease: EASE, delay: 0.03 * i }}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between font-mono text-[10.5px] text-subtle" aria-hidden>
        <span>{dayLabel(data[0].day, { month: "short", day: "numeric" })}</span>
        <span>Today</span>
      </div>
    </figure>
  );
}

/** Sign off a week, or ask for changes with a note. */
export function WeekDecision({
  slug,
  weekStart,
  decision,
  hasTime,
  tone = "light",
}: {
  slug: string;
  weekStart: string;
  decision: { status: "approved" | "changes_requested"; note: string | null; decided_by_name: string | null } | null;
  hasTime: boolean;
  tone?: "light" | "dark";
}) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const router = useRouter();
  const { toast } = useToast();
  const run = (status: "approved" | "changes_requested" | "undo", n?: string) =>
    start(async () => {
      const r = await decideClientWeekAction(slug, weekStart, status, n);
      toast(r.ok ? { tone: "success", title: r.message ?? "Saved" } : { tone: "error", title: r.error ?? "That didn't work." });
      if (r.ok) {
        setAsking(false);
        setNote("");
      }
      router.refresh();
    });

  if (decision) {
    const ok = decision.status === "approved";
    return (
      <div className="flex flex-wrap items-center gap-2">
        <motion.span
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 380, damping: 22 }}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium",
            ok ? "bg-[var(--signal-400)] text-ink-950" : "bg-[var(--amber-500)] text-ink-950",
          )}
        >
          {ok ? <Check className="h-3.5 w-3.5" aria-hidden /> : <MessageSquareWarning className="h-3.5 w-3.5" aria-hidden />}
          {ok ? "You approved this week" : "You asked for changes"}
        </motion.span>
        <Button
          size="sm"
          variant="ghost"
          loading={pending}
          icon={<RotateCcw className="h-3.5 w-3.5" />}
          className={tone === "dark" ? "text-white/75 hover:bg-white/10 hover:text-white" : undefined}
          onClick={() => run("undo")}
        >
          Change decision
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="accent" size="md" loading={pending} disabled={!hasTime} icon={<Check className="h-4 w-4" />} onClick={() => run("approved")}>
        Approve hours
      </Button>
      <Button
        variant="secondary"
        size="md"
        disabled={pending || !hasTime}
        icon={<MessageSquareWarning className="h-4 w-4" />}
        className={tone === "dark" ? "border-white/25 bg-white/10 text-white shadow-none hover:border-white/50" : undefined}
        onClick={() => setAsking(true)}
      >
        Request changes
      </Button>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title="Ask for changes"
        description="The team gets your note right away. To question one block of time, open it on the Timeline and comment there."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAsking(false)}>Cancel</Button>
            <Button loading={pending} disabled={!note.trim()} onClick={() => run("changes_requested", note)}>
              Send to the team
            </Button>
          </>
        }
      >
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: Tuesday's 3 hours on the logo look high. Can you check?" maxLength={1000} aria-label="What needs to change" rows={4} />
      </Dialog>
    </div>
  );
}
