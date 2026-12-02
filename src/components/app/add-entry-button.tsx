"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EntryForm } from "./entry-form";
import type { ProjectOption, TaskOption } from "./types";

export function AddEntryButton({
  slug,
  projects,
  tasks,
  people,
  label = "Add time",
  variant = "secondary",
  defaultDate,
}: {
  slug: string;
  projects: ProjectOption[];
  tasks: TaskOption[];
  people?: { id: string; name: string }[];
  label?: string;
  variant?: "secondary" | "primary" | "ghost";
  defaultDate?: string;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <Button variant={variant} size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Add time" description="For work you didn't time live. Times are in your local time zone.">
        {open && (
          <EntryForm
            slug={slug}
            projects={projects}
            tasks={tasks}
            people={people}
            defaultDate={defaultDate}
            onDone={() => {
              setOpen(false);
              router.refresh();
            }}
          />
        )}
      </Dialog>
    </>
  );
}
