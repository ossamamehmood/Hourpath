"use client";
import { ActionForm } from "@/components/ui/form";
import { Switch } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { emailPrefsAction } from "@/app/app/actions";

export function EmailPrefsForm({ on, configured }: { on: boolean; configured: boolean }) {
  return (
    <ActionForm action={emailPrefsAction}>
      <Switch
        name="emailNotifications"
        defaultChecked={on}
        label="Email me a copy of my notifications"
        hint={
          configured
            ? "Approvals, comments on your time, invoices, budget alerts and reminders. They always show in the app too."
            : "Email isn't set up on this HourPath yet, so these show in the app for now. Your choice is kept for when it is."
        }
      />
      <div>
        <SubmitButton size="sm" variant="secondary" pendingLabel="Saving…">
          Save
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
