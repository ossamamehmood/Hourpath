"use client";
import { useMemo, useState } from "react";
import { ImageOff } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { PublicSlot } from "@/server/services/share";
import { SlotDetails } from "@/components/app/slot-details";
import { PROJECT_COLOR_VAR, duration } from "@/lib/format";

type Cell = PublicSlot & { range: string };

function ActivityBar({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-[11px] text-subtle">No activity data</span>;
  const tone = pct >= 60 ? "var(--chart-billable)" : pct >= 30 ? "var(--amber-500)" : "var(--chart-nonbillable)";
  return (
    <span className="flex items-center gap-2" title={`Activity ${pct}%`}>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
        <span className="block h-full rounded-full" style={{ width: `${Math.max(3, pct)}%`, background: tone }} />
      </span>
      <span className="w-9 text-right text-[11px] tabular text-muted">{pct}%</span>
    </span>
  );
}

/** One day of a shared report as 10-minute blocks, grouped by hour, like the Timeline. */
export function DaySlots({ token, slots, timeZone, showActivity, showScreenshots, showApps }: { token: string; slots: PublicSlot[]; timeZone: string; showActivity: boolean; showScreenshots: boolean; showApps: boolean }) {
  const [viewing, setViewing] = useState<{ cell: Cell; shot: number } | null>(null);
  // One lane per person (when names are shared), each grouped by hour.
  const lanes = useMemo(() => {
    const hour = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" });
    const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
    const people = new Map<string, { name: string | null; seconds: number; hours: Map<number, { label: string; cells: Cell[] }> }>();
    for (const s of slots) {
      const who = s.member ?? "";
      if (!people.has(who)) people.set(who, { name: s.member, seconds: 0, hours: new Map() });
      const lane = people.get(who)!;
      lane.seconds += s.trackedSeconds;
      const at = new Date(s.slotStart);
      const h = Number(hour.format(at));
      const label = h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`;
      if (!lane.hours.has(h)) lane.hours.set(h, { label, cells: [] });
      lane.hours.get(h)!.cells.push({ ...s, range: `${time.format(at)} to ${time.format(new Date(at.getTime() + 600_000))}` });
    }
    return [...people.values()].map((p) => ({
      name: p.name,
      seconds: p.seconds,
      rows: [...p.hours.entries()].sort((a, b) => a[0] - b[0]).map(([h, v]) => ({ hour: h, ...v })),
    }));
  }, [slots, timeZone]);
  const named = lanes.length > 1 || Boolean(lanes[0]?.name);

  const shot = viewing ? viewing.cell.screenshots[viewing.shot] : null;
  const shotSrc = (id: string, thumb = false) => `/r/${token}/shots/${id}${thumb ? "?size=thumb" : ""}`;

  return (
    <div className="grid gap-10">
      {lanes.map((lane) => (
        <section key={lane.name ?? "all"} aria-label={lane.name ?? "Work this day"} className="grid gap-5">
          {named && (
            <h3 className="flex items-baseline justify-between gap-3 border-b border-line pb-2">
              <span className="text-[15px] font-semibold">{lane.name}</span>
              <span className="text-[13px] tabular text-muted">{duration(lane.seconds)}</span>
            </h3>
          )}
          {lane.rows.map((row) => (
        <section key={row.hour} aria-label={row.label} className="grid gap-2 sm:grid-cols-[3.5rem_minmax(0,1fr)] sm:gap-4">
          <h4 className="pt-1 font-mono text-xs font-medium tabular text-subtle">{row.label}</h4>
          <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {row.cells.map((c) => (
              <li key={`${c.slotStart}-${c.member ?? ""}-${c.project ?? ""}`} className="group flex flex-col overflow-hidden rounded-xl border border-line bg-raised">
                {showScreenshots &&
                  (c.screenshots.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setViewing({ cell: c, shot: 0 })}
                      className="relative block aspect-[16/10] w-full overflow-hidden bg-sunken"
                      aria-label={`Open the screenshot from ${c.range}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- private, link-checked image */}
                      <img src={shotSrc(c.screenshots[0].id, true)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]" />
                      {c.screenshots.length > 1 && (
                        <span className="absolute right-1.5 top-1.5 rounded-md bg-ink-950/75 px-1.5 py-0.5 text-[10.5px] font-medium text-white">{c.screenshots.length} screens</span>
                      )}
                    </button>
                  ) : (
                    <div className="grid aspect-[16/10] w-full place-items-center bg-sunken text-subtle">
                      <ImageOff className="h-4 w-4" aria-hidden />
                      <span className="sr-only">No screenshot</span>
                    </div>
                  ))}
                <div className="grid gap-1.5 p-2.5">
                  <span className="truncate text-[12px] font-medium">{c.range}</span>
                  <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: PROJECT_COLOR_VAR[c.projectColor ?? ""] ?? "var(--line-strong)" }} aria-hidden />
                    <span className="truncate">
                      {c.project ?? "No project"}
                    </span>
                  </span>
                  {showActivity && <ActivityBar pct={c.activityPct} />}
                  <span className="truncate text-[11px] text-subtle">
                    {c.topApp ?? (c.trackedSeconds < 600 ? `${Math.max(1, Math.round(c.trackedSeconds / 60))} of 10 min` : "Full 10 minutes")}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
        </section>
      ))}

      <Dialog open={Boolean(viewing)} onClose={() => setViewing(null)} title={viewing?.cell.range ?? ""} description={viewing ? [viewing.cell.project, viewing.cell.member].filter(Boolean).join(" · ") || undefined : undefined} size="lg">
        {viewing && shot && (
          <div className="grid gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- private, link-checked image */}
            <img src={shotSrc(shot.id)} alt={`Screenshot from ${viewing.cell.range}`} className="w-full rounded-lg border border-line" />
            <div className="flex flex-wrap items-center gap-2">
              {viewing.cell.screenshots.length > 1 &&
                viewing.cell.screenshots.map((s, i) => (
                  <Button key={s.id} size="sm" variant={i === viewing.shot ? "primary" : "secondary"} onClick={() => setViewing({ cell: viewing.cell, shot: i })}>
                    Screen {s.screen + 1}
                  </Button>
                ))}
              <a href={shotSrc(shot.id)} target="_blank" rel="noopener noreferrer" className="ml-auto text-[13px] text-muted underline underline-offset-4 hover:text-fg">
                Open full size
              </a>
            </div>
            <SlotDetails value={viewing.cell} showActivity={showActivity} showApps={showApps} />
          </div>
        )}
      </Dialog>
    </div>
  );
}
