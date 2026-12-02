"use client";
import { Plus, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { DialogButton } from "@/components/app/dialog-button";
import { ProjectForm, type ProjectFormValue } from "@/components/app/project-form";

type Shared = { slug: string; clients: { id: string; name: string }[]; people: { id: string; name: string }[]; currency: string; showRates: boolean };

export function NewProjectButton(props: Shared) {
  const router = useRouter();
  return (
    <DialogButton label="New project" title="New project" icon={<Plus className="h-4 w-4" />} openParam="new" dialogSize="lg">
      {(close) => (
        <ProjectForm
          {...props}
          onDone={(id) => {
            close();
            if (id) router.push(`/app/${props.slug}/projects/${id}`);
          }}
        />
      )}
    </DialogButton>
  );
}

export function EditProjectButton(props: Shared & { value: ProjectFormValue }) {
  return (
    <DialogButton label="Edit" title="Edit project" icon={<Pencil className="h-3.5 w-3.5" />} variant="secondary" dialogSize="lg">
      {(close) => <ProjectForm {...props} onDone={close} />}
    </DialogButton>
  );
}
