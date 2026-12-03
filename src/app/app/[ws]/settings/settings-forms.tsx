"use client";
import { useState } from "react";
import { useTimeZones } from "@/lib/use-client-value";
import { ActionForm } from "@/components/ui/form";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/field";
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
  trackActivity: boolean;
  trackApps: boolean;
  trackWindowTitles: boolean;
  allowSlotDelete: boolean;
  portalDetails: boolean;
  portalAmounts: boolean;
  invoicePrefix: string;
  invoiceNext: number;
  invoiceDetails: string;
  invoiceFooter: string;
  invoiceTax: number;
  invoiceTerms: number;
  autostop: number | null;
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
        hint="The desktop app takes a screenshot of each screen at a random moment in every capture interval. In the browser, people choose to share their screen."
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
      <Switch
        name="activity"
        defaultChecked={w.trackActivity}
        label="Record activity levels"
        hint="The desktop app counts keyboard and mouse use in each 10-minute slot and shows it as a percentage. It never records which keys or what was typed."
      />
      <Switch
        name="apps"
        defaultChecked={w.trackApps}
        label="Record which apps are used"
        hint="The desktop app notes the app in front, so the Timeline can show time per app."
      />
      <Switch
        name="windowTitles"
        defaultChecked={w.trackWindowTitles}
        label="Include window titles"
        hint="Titles can contain document names or email subjects. Only kept when app recording is on."
      />
      <Switch
        name="slotDelete"
        defaultChecked={w.allowSlotDelete}
        label="Let people delete their own 10-minute slots"
        hint="Removes that time with its screenshot and activity. Managers can always delete slots, and every deletion is logged."
      />
      <div><SubmitButton pendingLabel="Saving…">Save tracking policy</SubmitButton></div>
    </ActionForm>
  );
}

export function PortalForm({ slug, w }: { slug: string; w: W }) {
  return (
    <ActionForm action={updateWorkspaceAction.bind(null, slug)}>
      <input type="hidden" name="section" value="portal" />
      <Switch
        name="portalAmounts"
        defaultChecked={w.portalAmounts}
        label="Client viewers see amounts"
        hint="What's been billed, per project and per week, and budgets in money. Hours are always shown."
      />
      <Switch
        name="portalDetails"
        defaultChecked={w.portalDetails}
        label="Client viewers see screenshots and activity"
        hint="Only for time on their own projects: screenshots taken while that project's timer ran, activity levels and apps. Turn off to share hours and descriptions only."
      />
      <div><SubmitButton pendingLabel="Saving…">Save client portal</SubmitButton></div>
    </ActionForm>
  );
}

export function InvoiceSettingsForm({ slug, w }: { slug: string; w: W }) {
  return (
    <ActionForm action={updateWorkspaceAction.bind(null, slug)}>
      <input type="hidden" name="section" value="invoices" />
      <Field label="Your business details" name="details" optional hint="Address, tax or registration number, contact. Printed under your name on every invoice.">
        {(p) => <Textarea {...p} name="details" defaultValue={w.invoiceDetails} rows={4} maxLength={1000} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Number prefix" name="prefix">
          {(p) => <Input {...p} name="prefix" defaultValue={w.invoicePrefix} maxLength={12} />}
        </Field>
        <Field label="Next number" name="next">
          {(p) => <Input {...p} name="next" type="number" min={1} defaultValue={w.invoiceNext} />}
        </Field>
        <Field label="Default tax %" name="tax">
          {(p) => <Input {...p} name="tax" inputMode="decimal" defaultValue={String(w.invoiceTax)} />}
        </Field>
        <Field label="Due after (days)" name="terms">
          {(p) => <Input {...p} name="terms" type="number" min={0} max={365} defaultValue={w.invoiceTerms} />}
        </Field>
      </div>
      <p className="-mt-2 text-xs text-muted">
        Next invoice: <span className="font-medium text-fg">{w.invoicePrefix}{String(w.invoiceNext).padStart(4, "0")}</span>, in {w.currency}.
      </p>
      <Field label="Default note" name="footer" optional hint="Payment details or a thank-you. Added to new drafts; you can change it on each one.">
        {(p) => <Textarea {...p} name="footer" defaultValue={w.invoiceFooter} rows={3} maxLength={1000} />}
      </Field>
      <div><SubmitButton pendingLabel="Saving…">Save invoice settings</SubmitButton></div>
    </ActionForm>
  );
}

export function TimerPolicyForm({ slug, w }: { slug: string; w: W }) {
  return (
    <ActionForm action={updateWorkspaceAction.bind(null, slug)}>
      <input type="hidden" name="section" value="timers" />
      <Field
        label="Stop timers left running"
        name="autostop"
        hint="People are reminded once a timer passes 10 hours. You can also stop it for them: the entry ends at the limit, and they're told so they can fix it."
      >
        {(p) => (
          <Select {...p} name="autostop" defaultValue={w.autostop ? String(w.autostop) : ""}>
            <option value="">Never, just remind them</option>
            {[8, 10, 12, 16, 24].map((h) => (
              <option key={h} value={h}>After {h} hours</option>
            ))}
          </Select>
        )}
      </Field>
      <div><SubmitButton pendingLabel="Saving…">Save timer policy</SubmitButton></div>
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
