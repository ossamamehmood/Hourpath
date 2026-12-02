"use client";
import { useState } from "react";
import { useTimeZones } from "@/lib/use-client-value";
import { ActionForm } from "@/components/ui/form";
import { Field, Input, Select, Switch } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { deleteWorkspaceAction, updateWorkspaceAction } from "@/app/app/actions";

type W = {
  name: string;
  timezone: string;
  currency: string;
  weekStart: number;
  defaultRateCents: number | null;
  requireApproval: boolean;
  screenshotsEnabled: boolean;
  interval: number;
  retention: number;
};

export function GeneralForm({ slug, w }: { slug: string; w: W }) {
  const zones = useTimeZones(w.timezone);
  return (
    <ActionForm action={updateWorkspaceAction.bind(null, slug)}>
      <input type="hidden" name="section" value="general" />
      <Field label="Workspace name" name="name">
        {(p) => <Input {...p} name="name" defaultValue={w.name} required maxLength={80} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_120px_140px]">
        <Field label="Time zone" name="timezone" hint="Defines days and weeks for timesheets and reports.">
          {(p) => (
            <Select {...p} name="timezone" defaultValue={w.timezone}>
              {zones.map((z) => (
                <option key={z} value={z}>{z.replace(/_/g, " ")}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Currency" name="currency">
          {(p) => <Input {...p} name="currency" defaultValue={w.currency} maxLength={3} className="uppercase" />}
        </Field>
        <Field label="Week starts" name="weekStart">
          {(p) => (
            <Select {...p} name="weekStart" defaultValue={String(w.weekStart)}>
              <option value="1">Monday</option>
              <option value="0">Sunday</option>
              <option value="6">Saturday</option>
            </Select>
          )}
        </Field>
      </div>
      <Field label={`Default hourly rate (${w.currency})`} name="defaultRate" optional hint="Used when neither the project nor the person has a rate.">
        {(p) => <Input {...p} name="defaultRate" inputMode="decimal" defaultValue={w.defaultRateCents != null ? String(w.defaultRateCents / 100) : ""} className="max-w-48" />}
      </Field>
      <Switch name="requireApproval" defaultChecked={w.requireApproval} label="Ask people to submit weekly timesheets" hint="Shows a reminder on timesheets. Submitted and approved weeks are locked for editing." />
      <div><SubmitButton pendingLabel="Saving…">Save settings</SubmitButton></div>
    </ActionForm>
  );
}

export function CaptureForm({ slug, w }: { slug: string; w: W }) {
  return (
    <ActionForm action={updateWorkspaceAction.bind(null, slug)}>
      <input type="hidden" name="section" value="capture" />
      <Switch
        name="enabled"
        defaultChecked={w.screenshotsEnabled}
        label="Allow optional screen capture"
        hint="People who track time can choose to share their screen while their timer runs. Nobody is captured without starting it themselves, and everyone is notified when this changes."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Capture every" name="interval">
          {(p) => (
            <Select {...p} name="interval" defaultValue={String(w.interval)}>
              {[2, 3, 5, 10, 15, 20, 30].map((m) => (
                <option key={m} value={m}>{m} minutes</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Keep captures for" name="retention" hint="Older captures are deleted automatically every day.">
          {(p) => (
            <Select {...p} name="retention" defaultValue={String(w.retention)}>
              {[7, 14, 30, 60, 90, 180].map((d) => (
                <option key={d} value={d}>{d} days</option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <div><SubmitButton pendingLabel="Saving…">Save capture policy</SubmitButton></div>
    </ActionForm>
  );
}

export function DeleteWorkspaceForm({ slug, name }: { slug: string; name: string }) {
  const [typed, setTyped] = useState("");
  return (
    <ActionForm action={deleteWorkspaceAction.bind(null, slug)}>
      <Field label={`Type "${name}" to confirm`} name="confirm">
        {(p) => <Input {...p} name="confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />}
      </Field>
      <div>
        <SubmitButton variant="danger" disabled={typed.trim() !== name} pendingLabel="Deleting…">
          Delete workspace and all its data
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
