"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ListTodo, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/ui/form";
import { Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { deleteTaskAction, saveTaskAction, setTaskStatusAction } from "@/app/app/actions";
import { duration } from "@/lib/format";
import { cn } from "@/lib/cn";

type Task = { id: string; name: string; status: "open" | "done"; assigneeId: string | null; assigneeName: string | null; estimateMinutes: number | null; trackedSeconds: number };

export function TasksPanel({
  slug,
  projectId,
  tasks,
  people,
  canManage,
  currentUserId,
}: {
  slug: string;
  projectId: string;
  tasks: Task[];
  people: { id: string; name: string }[];
  canManage: boolean;
  currentUserId: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, start] = useTransition();
  const [formKey, setFormKey] = useState(0);
  const toggle = (t: Task) =>
    start(async () => {
      const r = await setTaskStatusAction(slug, t.id, t.status === "open" ? "done" : "open");
      if (!r.ok) toast({ tone: "error", title: r.error ?? "Couldn't update the task." });
      router.refresh();
    });
  return (
    <div>
      {tasks.length === 0 ? (
        <EmptyState icon={<ListTodo className="h-6 w-6" />} title="No tasks" body="Tasks let people track time against specific pieces of work." className="py-8" />
      ) : (
        <ul className="divide-y divide-[var(--line)] border-y border-line">
          {tasks.map((t) => {
            const mayToggle = canManage || t.assigneeId === currentUserId;
            const over = t.estimateMinutes && t.trackedSeconds > t.estimateMinutes * 60;
            return (
              <li key={t.id} className="group flex items-center gap-3 px-5 py-2.5">
                <button
                  disabled={!mayToggle || pending}
                  onClick={() => toggle(t)}
                  aria-label={t.status === "done" ? `Reopen ${t.name}` : `Mark ${t.name} done`}
                  className={cn(
                    "grid h-5 w-5 shrink-0 place-items-center rounded-full border transition",
                    t.status === "done" ? "border-transparent bg-signal text-ink-950" : "border-line-strong hover:border-fg",
                    !mayToggle && "cursor-default opacity-60",
                  )}
                >
                  {t.status === "done" && <Check className="h-3 w-3" strokeWidth={3} />}
                </button>
                <span className={cn("min-w-0 flex-1 truncate text-sm", t.status === "done" && "text-subtle line-through")}>{t.name}</span>
                {t.assigneeName && (
                  <span className="hidden items-center gap-1.5 text-xs text-muted sm:flex">
                    <Avatar name={t.assigneeName} size={20} /> {t.assigneeName.split(" ")[0]}
                  </span>
                )}
                <span className={cn("w-28 text-right text-xs tabular", over ? "text-danger" : "text-muted")}>
                  {duration(t.trackedSeconds)}
                  {t.estimateMinutes ? ` / ${duration(t.estimateMinutes * 60)}` : ""}
                </span>
                {canManage && (
                  <button
                    onClick={() =>
                      start(async () => {
                        const r = await deleteTaskAction(slug, t.id);
                        if (!r.ok) toast({ tone: "error", title: r.error ?? "Couldn't delete." });
                        router.refresh();
                      })
                    }
                    className="grid h-7 w-7 place-items-center rounded-md text-subtle opacity-0 transition hover:bg-sunken hover:text-danger group-hover:opacity-100 focus-visible:opacity-100"
                    aria-label={`Delete ${t.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canManage && (
        <ActionForm
          key={formKey}
          action={saveTaskAction.bind(null, slug)}
          toastSuccess={false}
          inlineError={false}
          onSuccess={() => {
            setFormKey((k) => k + 1);
            router.refresh();
          }}
          className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-[1fr_150px_90px_auto]"
        >
          <input type="hidden" name="projectId" value={projectId} />
          <Input name="name" placeholder="Add a task" aria-label="Task name" required maxLength={160} />
          <Select name="assigneeId" aria-label="Assignee" defaultValue="">
            <option value="">Unassigned</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
          <Input name="estimate" placeholder="Est. h" inputMode="decimal" aria-label="Estimate in hours" />
          <SubmitButton variant="secondary">Add</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
