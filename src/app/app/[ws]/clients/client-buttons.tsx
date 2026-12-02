"use client";
import { Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { DialogButton } from "@/components/app/dialog-button";
import { ClientForm, type ClientFormValue } from "@/components/app/client-form";

export function NewClientButton({ slug }: { slug: string }) {
  const router = useRouter();
  return (
    <DialogButton label="New client" title="New client" icon={<Plus className="h-4 w-4" />} openParam="new">
      {(close) => (
        <ClientForm
          slug={slug}
          onDone={(id) => {
            close();
            if (id) router.push(`/app/${slug}/clients/${id}`);
          }}
        />
      )}
    </DialogButton>
  );
}

export function EditClientButton({ slug, value }: { slug: string; value: ClientFormValue }) {
  return (
    <DialogButton label="Edit" title="Edit client" icon={<Pencil className="h-3.5 w-3.5" />} variant="secondary">
      {(close) => <ClientForm slug={slug} value={value} onDone={close} />}
    </DialogButton>
  );
}
