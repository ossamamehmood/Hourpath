"use client";
import { useState, useTransition } from "react";
import { Lock, MoreHorizontal, Pencil, Play, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { Menu, MenuItem } from "@/components/ui/menu";
import { Badge, ProjectDot } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { continueEntryAction, deleteEntryAction } from "@/app/app/actions";
import { duration } from "@/lib/format";
import { EntryForm } from "./entry-form";
import type { EntryDTO, ProjectOption, TaskOption } from "./types";

function time(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function EntriesList({
  slug,
  entries,
  projects,
  tasks,
  currentUserId,
  canEditOthers,
  showPerson,
  range,
}: {
  slug: string;
  entries: EntryDTO[];
  projects: ProjectOption[];
  tasks: TaskOption[];
  currentUserId: string;
  canEditOthers: boolean;
  showPerson?: boolean;
  /** Only show local days inside this inclusive YYYY-MM-DD range. */
  range?: { from: string; to: string };
}) {
  const [editing, setEditing] = useState<EntryDTO | null>(null);
  const [confirm, setConfirm] = useState<EntryDTO | null>(null);
  const [pending, start] = useTransition();
  const { toast } = useToast();
  const router = useRouter();

  // Group by local calendar day (the viewer's own day boundaries).
  const groups = new Map<string, EntryDTO[]>();
  for (const e of entries) {
    const k = dayKey(e.startedAt);
    if (range && (k < range.from || k > range.to)) continue;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }

  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast({ tone: "error", title: r.error ?? "That didn't work." });
      else if (r.message) toast({ tone: "success", title: r.message });
      router.refresh();
    });

  return (
    <>
      <div className="grid gap-5">
        {[...groups.entries()].map(([day, list]) => {
          const total = list.reduce((s, e) => s + e.seconds, 0);
          const label = new Date(`${day}T12:00:00`).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });
          return (
            <section key={day} aria-label={label} className="overflow-hidden rounded-2xl border border-line bg-raised shadow-1">
              <header className="flex items-center justify-between border-b border-line bg-[color-mix(in_oklab,var(--bg-raised)_94%,var(--fg))] px-5 py-2.5">
                <h3 className="text-[13px] font-semibold">{label}</h3>
                <span className="tabular text-[13px] text-muted">{duration(total)}</span>
              </header>
              <ul>
                {list.map((e) => {
                  const mine = e.userId === currentUserId;
                  const editable = (mine || canEditOthers) && Boolean(e.endedAt) && !(e.locked && !canEditOthers);
                  return (
                    <li key={e.id} className="group flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-3 last:border-b-0 hover:bg-[color-mix(in_oklab,var(--signal-500)_8%,var(--bg-raised))]">
                      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
                        <ProjectDot color={e.projectColor} />
                        <div className="min-w-0">
                          <p className="truncate text-sm">{e.description || <span className="text-subtle">No description</span>}</p>
                          <p className="truncate text-xs text-muted">
                            {showPerson && <span className="text-fg">{e.userName} · </span>}
                            {e.projectName ?? "No project"}
                            {e.clientName && ` · ${e.clientName}`}
                            {e.taskName && ` · ${e.taskName}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted">
                        {!e.billable && <Badge tone="outline">Non-billable</Badge>}
                        {e.source === "manual" && <Badge>Manual</Badge>}
                        {e.locked && (
                          <span title="In an approved or submitted week" className="flex items-center gap-1">
                            <Lock className="h-3 w-3" /> Locked
                          </span>
                        )}
                        <span className="tabular">
                          {time(e.startedAt)} – {e.endedAt ? time(e.endedAt) : "now"}
                        </span>
                      </div>
                      <span className="w-20 text-right tabular text-sm font-medium">{e.endedAt ? duration(e.seconds) : <Badge tone="accent">Running</Badge>}</span>
                      <div className="flex w-[72px] justify-end gap-1">
                        {mine && e.endedAt && (
                          <button
                            onClick={() => run(() => continueEntryAction(slug, e.id, crypto.randomUUID()))}
                            disabled={pending}
                            className="grid h-8 w-8 place-items-center rounded-md text-subtle opacity-100 transition hover:bg-sunken hover:text-fg sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                            aria-label={`Continue: ${e.description || e.projectName || "entry"}`}
                            title="Continue this work"
                          >
                            <Play className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {editable && (
                          <Menu
                            label="Entry actions"
                            trigger={(p) => (
                              <button {...p} className="grid h-8 w-8 place-items-center rounded-md text-subtle hover:bg-sunken hover:text-fg" aria-label="More actions">
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                            )}
                          >
                            {(close) => (
                              <>
                                <MenuItem onClick={() => { close(); setEditing(e); }}>
                                  <Pencil className="h-4 w-4 text-subtle" /> Edit
                                </MenuItem>
                                <MenuItem danger onClick={() => { close(); setConfirm(e); }}>
                                  <Trash2 className="h-4 w-4" /> Delete
                                </MenuItem>
                              </>
                            )}
                          </Menu>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit entry" description={editing && editing.userId !== currentUserId ? `Editing ${editing.userName}'s time. This is recorded in the activity log.` : undefined}>
        {editing && <EntryForm slug={slug} projects={projects} tasks={tasks} entry={editing} onDone={() => { setEditing(null); router.refresh(); }} />}
      </Dialog>

      <Dialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        title="Delete this entry?"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              variant="danger"
              loading={pending}
              onClick={() => {
                const e = confirm!;
                setConfirm(null);
                run(() => deleteEntryAction(slug, e.id));
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">
          {confirm ? `${duration(confirm.seconds)} on ${confirm.projectName ?? "no project"} will be removed from timesheets and reports.` : ""}
        </p>
      </Dialog>
    </>
  );
}
