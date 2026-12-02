"use client";
import { ActionForm } from "@/components/ui/form";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { saveClientAction } from "@/app/app/actions";

export type ClientFormValue = { id?: string; name?: string; contactName?: string | null; contactEmail?: string | null; notes?: string | null };

export function ClientForm({ slug, value = {}, onDone }: { slug: string; value?: ClientFormValue; onDone?: (id?: string) => void }) {
  return (
    <ActionForm action={saveClientAction.bind(null, slug)} onSuccess={(s) => onDone?.(s.data?.id as string | undefined)}>
      <input type="hidden" name="id" value={value.id ?? ""} />
      <Field label="Client name" name="name">
        {(p) => <Input {...p} name="name" defaultValue={value.name} required maxLength={120} autoFocus />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Contact name" name="contactName" optional>
          {(p) => <Input {...p} name="contactName" defaultValue={value.contactName ?? ""} maxLength={120} />}
        </Field>
        <Field label="Contact email" name="contactEmail" optional>
          {(p) => <Input {...p} type="email" name="contactEmail" defaultValue={value.contactEmail ?? ""} />}
        </Field>
      </div>
      <Field label="Notes" name="notes" optional hint="Internal only. Never shown on shared reports.">
        {(p) => <Textarea {...p} name="notes" defaultValue={value.notes ?? ""} rows={3} maxLength={2000} />}
      </Field>
      <SubmitButton pendingLabel="Saving…">{value.id ? "Save client" : "Add client"}</SubmitButton>
    </ActionForm>
  );
}
