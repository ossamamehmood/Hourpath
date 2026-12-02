"use client";
import { useState } from "react";
import { ActionForm } from "@/components/ui/form";
import { Field, Input, Select, Textarea, Switch } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { saveEntryAction } from "@/app/app/actions";
import { ProjectPicker } from "./project-picker";
import type { EntryDTO, ProjectOption, TaskOption } from "./types";

function localParts(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

function minutesBetween(start: string, end: string) {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  let m = eh * 60 + em - (sh * 60 + sm);
  if (m <= 0) m += 24 * 60;
  return m;
}

/**
 * Add or edit a finished entry. Times are entered in the browser's local time;
 * the browser sends its UTC offset for that date so the server stores the
 * exact instant (handles DST and travel correctly).
 */
export function EntryForm({
  slug,
  projects,
  tasks,
  entry,
  people,
  defaultDate,
  onDone,
}: {
  slug: string;
  projects: ProjectOption[];
  tasks: TaskOption[];
  entry?: EntryDTO;
  people?: { id: string; name: string }[];
  defaultDate?: string;
  onDone?: () => void;
}) {
  const [now] = useState(() => new Date());
  const initial = entry
    ? { date: localParts(entry.startedAt).date, start: localParts(entry.startedAt).time, end: entry.endedAt ? localParts(entry.endedAt).time : localParts(now.toISOString()).time }
    : { date: defaultDate ?? localParts(now.toISOString()).date, start: "09:00", end: "10:00" };
  const [date, setDate] = useState(initial.date);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [projectId, setProjectId] = useState<string | null>(entry?.projectId ?? null);
  const [billable, setBillable] = useState(entry?.billable ?? true);
  const [requestId] = useState(() => crypto.randomUUID());
  // Offset for this specific date (DST-aware). This form only renders in the browser.
  const offset = new Date(`${date}T${start || "00:00"}:00`).getTimezoneOffset() || 0;
  const projectTasks = tasks.filter((t) => t.projectId === projectId && (t.status === "open" || t.id === entry?.taskId));
  const mins = start && end ? minutesBetween(start, end) : 0;

  return (
    <ActionForm action={saveEntryAction.bind(null, slug)} onSuccess={() => onDone?.()}>
      <input type="hidden" name="id" value={entry?.id ?? ""} />
      <input type="hidden" name="clientRequestId" value={requestId} />
      <input type="hidden" name="tzOffset" value={offset} />
      <input type="hidden" name="projectId" value={projectId ?? ""} />
      {people && people.length > 1 && !entry && (
        <Field label="Person" name="userId">
          {(p) => (
            <Select {...p} name="userId" defaultValue="">
              <option value="">Me</option>
              {people.map((x) => (
                <option key={x.id} value={x.id}>{x.name}</option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <Field label="What did you work on?" name="description" optional>
        {(p) => <Textarea {...p} name="description" defaultValue={entry?.description} rows={2} maxLength={2000} className="min-h-[64px]" />}
      </Field>
      <div className="grid gap-1.5">
        <span className="text-[13px] font-medium">Project</span>
        <ProjectPicker
          projects={projects}
          value={projectId}
          onChange={(p) => {
            setProjectId(p?.id ?? null);
            if (p) setBillable(p.billable);
          }}
        />
      </div>
      {projectTasks.length > 0 && (
        <Field label="Task" name="taskId" optional>
          {(p) => (
            <Select {...p} name="taskId" defaultValue={entry?.taskId ?? ""}>
              <option value="">No task</option>
              {projectTasks.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <div className="grid grid-cols-[1.3fr_1fr_1fr] gap-3">
        <Field label="Date" name="date">
          {(p) => <Input {...p} type="date" name="date" value={date} onChange={(e) => setDate(e.target.value)} required />}
        </Field>
        <Field label="Start" name="startedAt">
          {(p) => <Input {...p} type="time" name="start" value={start} onChange={(e) => setStart(e.target.value)} required />}
        </Field>
        <Field label="End" name="endedAt">
          {(p) => <Input {...p} type="time" name="end" value={end} onChange={(e) => setEnd(e.target.value)} required />}
        </Field>
      </div>
      <p className="-mt-2 text-xs text-muted">
        Duration: <span className="tabular text-fg">{Math.floor(mins / 60)}h {mins % 60}m</span>
        {end <= start && start !== end && " (ends the next day)"}
      </p>
      <Switch name="billable" checked={billable} onChange={(e) => setBillable(e.target.checked)} label="Billable" hint="Counts toward client invoices and billable reports." />
      <SubmitButton pendingLabel="Saving…">{entry ? "Save changes" : "Add time"}</SubmitButton>
    </ActionForm>
  );
}
