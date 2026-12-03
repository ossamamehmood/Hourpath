"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImageOff, Trash2 } from "lucide-react";
import { deleteSlotAction } from "@/app/app/actions";
import { SlotDetails } from "@/components/app/slot-details";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ProjectDot } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import type { SlotView } from "@/server/services/slots";

export type SlotCell = SlotView & { range: string; over: boolean };
export type HourRow = { hour: number; label: string; cells: (SlotCell | null)[] };

export function MemberPicker({ slug, date, value, members }: { slug: string; date: string; value: string; members: { id: string; name: string }[] }) {
  const router = useRouter();
  return (
    <select
      aria-label="Person"
      value={value}
      onChange={(e) => router.push(`/app/${slug}/timeline?date=${date}&member=${e.target.value}`)}
      className="h-10 max-w-[14rem] rounded-[10px] border border-line-strong bg-raised px-3 text-sm"
    >
      {members.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </select>
  );
}

/** Activity level: colour shows the band, the number carries the value. */
function ActivityBar({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-[11px] text-subtle">No activity data</span>;
  const tone = pct >= 50 ? "bg-[var(--chart-1)]" : pct >= 20 ? "bg-[var(--chart-3)]" : "bg-[var(--chart-5)]";
  return (
    <span className="flex items-center gap-2" title={`${pct}% active`}>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
        <span className={cn("block h-full rounded-full", tone)} style={{ width: `${Math.max(3, pct)}%` }} />
      </span>
      <span className="font-mono text-[11px] tabular text-muted">{pct}%</span>
    </span>
  );
}

export function TimelineHours({ slug, userId, canDelete, rows }: { slug: string; userId: string; canDelete: boolean; rows: HourRow[] }) {
  const [viewing, setViewing] = useState<{ slot: SlotCell; shot: number } | null>(null);
  const [deleting, setDeleting] = useState<SlotCell | null>(null);
  const [pending, start] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  const confirmDelete = () => {
    const s = deleting;
    if (!s) return;
    start(async () => {
      const r = await deleteSlotAction(slug, userId, s.slotStart);
      if (r.ok) {
        toast({ tone: "success", title: r.message ?? "Slot deleted" });
        setDeleting(null);
        router.refresh();
      } else toast({ tone: "error", title: r.error ?? "Couldn't delete that slot." });
    });
  };

  const shot = viewing ? viewing.slot.screenshots[viewing.shot] : null;

  return (
    <div className="grid gap-5 px-5 pb-6">
      {rows.map((row) => (
        <section key={row.hour} aria-label={row.label} className="grid gap-2 sm:grid-cols-[3.5rem_minmax(0,1fr)] sm:gap-4">
          <h3 className="pt-1 font-mono text-xs font-medium tabular text-subtle">{row.label}</h3>
          <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
            {row.cells.map((c, i) =>
              c ? (
                <li key={c.slotStart} className="group relative flex flex-col overflow-hidden rounded-xl border border-line bg-bg">
                  {c.screenshots.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setViewing({ slot: c, shot: 0 })}
                      className="relative block aspect-[16/10] w-full overflow-hidden bg-sunken"
                      aria-label={`Open the screenshot from ${c.range}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-checked image */}
                      <img
                        src={`/api/w/${slug}/captures/${c.screenshots[0].id}?size=thumb`}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      {c.screenshots.length > 1 && (
                        <span className="absolute right-1.5 top-1.5 rounded-md bg-ink-950/75 px-1.5 py-0.5 text-[10.5px] font-medium text-white">
                          {c.screenshots.length} screens
                        </span>
                      )}
                    </button>
                  ) : (
                    <div className="grid aspect-[16/10] w-full place-items-center bg-sunken text-subtle">
                      <ImageOff className="h-4 w-4" aria-hidden />
                      <span className="sr-only">No screenshot</span>
                    </div>
                  )}
                  <div className="grid gap-1.5 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[12px] font-medium">{c.range}</span>
                      {c.running && <span className="live-dot" aria-label="In progress" />}
                    </div>
                    <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted">
                      {c.projectColor && <ProjectDot color={c.projectColor} />}
                      <span className="truncate">{c.projectName ?? "No project"}</span>
                    </span>
                    <ActivityBar pct={c.activityPct} />
                    <span className="flex items-center justify-between gap-2 text-[11px] text-subtle">
                      <span className="truncate">{c.topApp ?? (c.trackedSeconds < 600 ? `${Math.round(c.trackedSeconds / 60)} of 10 min` : "Full slot")}</span>
                      {canDelete && c.over && (
                        <button
                          type="button"
                          onClick={() => setDeleting(c)}
                          className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-subtle hover:bg-danger-soft hover:text-danger focus-visible:bg-danger-soft"
                          aria-label={`Delete ${c.range}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </span>
                  </div>
                </li>
              ) : (
                <li key={`${row.hour}-${i}`} className="hidden rounded-xl border border-dashed border-line xl:block" aria-hidden />
              ),
            )}
          </ol>
        </section>
      ))}

      <Dialog open={Boolean(viewing)} onClose={() => setViewing(null)} title={viewing?.slot.range ?? ""} description={viewing?.slot.projectName ?? undefined} size="lg">
        {viewing && shot && (
          <div className="grid gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-checked image */}
            <img src={`/api/w/${slug}/captures/${shot.id}`} alt={`Screenshot from ${viewing.slot.range}`} className="w-full rounded-lg border border-line" />
            {viewing.slot.screenshots.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {viewing.slot.screenshots.map((s, i) => (
                  <Button key={s.id} size="sm" variant={i === viewing.shot ? "primary" : "secondary"} onClick={() => setViewing({ slot: viewing.slot, shot: i })}>
                    Screen {s.screen + 1}
                  </Button>
                ))}
              </div>
            )}
            <SlotDetails value={viewing.slot} />
          </div>
        )}
      </Dialog>

      <Dialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete this slot?"
        description={deleting ? `${deleting.range}. This removes the tracked time in it, plus its screenshot, activity and app data. It can't be undone.` : undefined}
        size="sm"
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(null)}>
            Keep it
          </Button>
          <Button variant="danger" loading={pending} onClick={confirmDelete}>
            Delete slot
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
