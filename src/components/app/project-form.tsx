"use client";
import { useState } from "react";
import { ActionForm } from "@/components/ui/form";
import { Field, Input, Select, Textarea, Switch, Checkbox } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { saveProjectAction } from "@/app/app/actions";
import { PROJECT_COLORS, PROJECT_COLOR_LABEL, PROJECT_COLOR_VAR } from "@/lib/format";
import { cn } from "@/lib/cn";

export type ProjectFormValue = {
  id?: string;
  name?: string;
  description?: string | null;
  clientId?: string | null;
  color?: string;
  billable?: boolean;
  rateCents?: number | null;
  billingType?: "hourly" | "fixed";
  fixedPriceCents?: number | null;
  budgetMinutes?: number | null;
  budgetCents?: number | null;
  deadline?: string | null;
  visibility?: "workspace" | "members";
  memberIds?: string[];
};

export function ProjectForm({
  slug,
  value = {},
  clients,
  people,
  currency,
  showRates,
  onDone,
}: {
  slug: string;
  value?: ProjectFormValue;
  clients: { id: string; name: string }[];
  people: { id: string; name: string }[];
  currency: string;
  showRates: boolean;
  onDone?: (id?: string) => void;
}) {
  const [color, setColor] = useState(value.color ?? "signal");
  const [budget, setBudget] = useState<"none" | "hours" | "money">(value.budgetMinutes ? "hours" : value.budgetCents ? "money" : "none");
  const [visibility, setVisibility] = useState(value.visibility ?? "workspace");
  const [billing, setBilling] = useState<"hourly" | "fixed">(value.billingType ?? "hourly");
  return (
    <ActionForm action={saveProjectAction.bind(null, slug)} onSuccess={(s) => onDone?.(s.data?.id as string | undefined)}>
      <input type="hidden" name="id" value={value.id ?? ""} />
      <input type="hidden" name="color" value={color} />
      <input type="hidden" name="budgetType" value={budget} />
      <input type="hidden" name="billingType" value={billing} />
      <input type="hidden" name="membersSubmitted" value="1" />
      <Field label="Project name" name="name">
        {(p) => <Input {...p} name="name" defaultValue={value.name} required maxLength={120} autoFocus />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Client" name="clientId" optional>
          {(p) => (
            <Select {...p} name="clientId" defaultValue={value.clientId ?? ""}>
              <option value="">Internal (no client)</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          )}
        </Field>
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-[13px] font-medium">Color</legend>
          <div className="flex h-10 items-center gap-1.5" role="radiogroup" aria-label="Project color">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={PROJECT_COLOR_LABEL[c]}
                title={PROJECT_COLOR_LABEL[c]}
                onClick={() => setColor(c)}
                className={cn("h-7 w-7 rounded-full border-2 transition-transform", color === c ? "scale-110 border-fg" : "border-transparent hover:scale-105")}
                style={{ background: PROJECT_COLOR_VAR[c] }}
              />
            ))}
          </div>
        </fieldset>
      </div>
      <Field label="Description" name="description" optional hint="Shown to clients on shared reports if you choose to include descriptions.">
        {(p) => <Textarea {...p} name="description" defaultValue={value.description ?? ""} rows={2} maxLength={2000} />}
      </Field>
      <Switch name="billable" defaultChecked={value.billable ?? true} label="Billable by default" hint="New time on this project starts as billable. People can change it per entry." />
      {showRates && (
        <fieldset className="grid gap-3">
          <legend className="mb-1.5 text-[13px] font-medium">How this project is billed</legend>
          <div className="inline-flex w-fit rounded-[10px] border border-line bg-sunken p-0.5 text-sm" role="radiogroup" aria-label="How this project is billed">
            {(["hourly", "fixed"] as const).map((b) => (
              <button
                key={b}
                type="button"
                role="radio"
                aria-checked={billing === b}
                onClick={() => setBilling(b)}
                className={cn("rounded-[8px] px-3 py-1.5 transition", billing === b ? "bg-raised font-medium text-fg shadow-1" : "text-muted hover:text-fg")}
              >
                {b === "hourly" ? "Hourly rate" : "Fixed price"}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {billing === "hourly" ? (
              <Field label={`Hourly rate (${currency})`} name="rate" optional hint="Overrides personal and workspace rates. Use 0 to bill nothing.">
                {(p) => <Input {...p} name="rate" inputMode="decimal" defaultValue={value.rateCents != null ? (value.rateCents / 100).toString() : ""} placeholder="e.g. 85" />}
              </Field>
            ) : (
              <Field label={`Fixed price (${currency})`} name="fixedPrice" hint="The agreed price for the whole project. Reports and client links show this amount, whatever the hours.">
                {(p) => <Input {...p} name="fixedPrice" inputMode="decimal" required defaultValue={value.fixedPriceCents != null ? (value.fixedPriceCents / 100).toString() : ""} placeholder="e.g. 2500" />}
              </Field>
            )}
            <Field label="Deadline" name="deadline" optional>
              {(p) => <Input {...p} type="date" name="deadline" defaultValue={value.deadline ?? ""} />}
            </Field>
          </div>
          {billing === "hourly" && value.id && (
            <Checkbox name="applyRateToPast" defaultChecked label="Also use this rate for time already tracked on this project" hint="Updates the amounts in reports and client links. Leave it off to keep past amounts as they are." />
          )}
        </fieldset>
      )}
      {!showRates && <input type="hidden" name="deadline" value={value.deadline ?? ""} />}
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-[13px] font-medium">Budget</legend>
        <div className="inline-flex w-fit rounded-[10px] border border-line bg-sunken p-0.5 text-sm" role="radiogroup">
          {(["none", "hours", ...(showRates ? (["money"] as const) : [])] as const).map((b) => (
            <button
              key={b}
              type="button"
              role="radio"
              aria-checked={budget === b}
              onClick={() => setBudget(b)}
              className={cn("rounded-[8px] px-3 py-1.5 transition", budget === b ? "bg-raised font-medium text-fg shadow-1" : "text-muted hover:text-fg")}
            >
              {b === "none" ? "No budget" : b === "hours" ? "Hours" : "Amount"}
            </button>
          ))}
        </div>
        {budget === "hours" && (
          <Field label="Budget in hours" name="budgetHours">
            {(p) => <Input {...p} name="budgetHours" inputMode="decimal" defaultValue={value.budgetMinutes ? String(value.budgetMinutes / 60) : ""} placeholder="e.g. 40" />}
          </Field>
        )}
        {budget === "money" && (
          <Field label={`Budget (${currency})`} name="budgetMoney" hint="Compared against billable time × rate.">
            {(p) => <Input {...p} name="budgetMoney" inputMode="decimal" defaultValue={value.budgetCents ? String(value.budgetCents / 100) : ""} placeholder="e.g. 5000" />}
          </Field>
        )}
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-[13px] font-medium">Who can track time here</legend>
        <input type="hidden" name="visibility" value={visibility} />
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ["workspace", "Everyone in the workspace", "Freelancers still need to be added."],
              ["members", "Only assigned people", "Managers always see every project."],
            ] as const
          ).map(([v, t, d]) => (
            <button
              key={v}
              type="button"
              onClick={() => setVisibility(v)}
              aria-pressed={visibility === v}
              className={cn("rounded-xl border p-3 text-left transition", visibility === v ? "border-fg bg-raised shadow-1" : "border-line hover:border-line-strong")}
            >
              <span className="block text-sm font-medium">{t}</span>
              <span className="text-xs text-muted">{d}</span>
            </button>
          ))}
        </div>
        {people.length > 0 && (
          <div className="mt-1 grid max-h-44 gap-2 overflow-y-auto rounded-xl border border-line p-3 sm:grid-cols-2">
            {people.map((m) => (
              <Checkbox key={m.id} name="members" value={m.id} defaultChecked={value.memberIds?.includes(m.id)} label={<span className="font-normal">{m.name}</span>} />
            ))}
          </div>
        )}
      </fieldset>
      <SubmitButton pendingLabel="Saving…">{value.id ? "Save project" : "Create project"}</SubmitButton>
    </ActionForm>
  );
}
