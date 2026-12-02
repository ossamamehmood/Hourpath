"use client";
import { useState } from "react";
import { useBrowserTimeZone, useTimeZones } from "@/lib/use-client-value";
import { ActionForm } from "@/components/ui/form";
import { Field, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { createWorkspaceAction } from "../actions";

const CURRENCIES = ["USD", "EUR", "GBP", "PKR", "AED", "CAD", "AUD", "INR", "SGD", "SAR"];

function toSlug(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 40)
    .replace(/^-|-$/g, "");
}

export function OnboardingForm({ suggestedName }: { suggestedName: string }) {
  const [name, setName] = useState(suggestedName);
  const [slug, setSlug] = useState(toSlug(suggestedName));
  const [touched, setTouched] = useState(false);
  const detected = useBrowserTimeZone();
  const [picked, setTz] = useState<string | null>(null);
  const tz = picked ?? detected;
  const zones = useTimeZones(tz);

  return (
    <ActionForm action={createWorkspaceAction} className="gap-5">
      <Field label="Workspace name" name="name" hint="Usually your agency or studio name.">
        {(p) => (
          <Input
            {...p}
            name="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!touched) setSlug(toSlug(e.target.value));
            }}
            required
            autoFocus
            maxLength={80}
          />
        )}
      </Field>
      <Field label="Workspace URL" name="slug">
        {(p) => (
          <div className="flex items-center rounded-[10px] border border-line-strong bg-sunken pl-3 text-sm text-subtle focus-within:border-focus">
            <span className="shrink-0">hourpath.vercel.app/app/</span>
            <input
              {...p}
              name="slug"
              value={slug}
              onChange={(e) => {
                setTouched(true);
                setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
              }}
              className="h-10 min-w-0 flex-1 rounded-r-[10px] bg-raised px-2 text-fg outline-none"
              required
              minLength={3}
              maxLength={48}
            />
          </div>
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
        <Field label="Time zone" name="timezone" hint="Days and weeks in reports follow this zone.">
          {(p) => (
            <Select {...p} name="timezone" value={tz} onChange={(e) => setTz(e.target.value)}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z.replace(/_/g, " ")}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Currency" name="currency">
          {(p) => (
            <Select {...p} name="currency" defaultValue="USD">
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Weeks start on" name="weekStart">
        {(p) => (
          <Select {...p} name="weekStart" defaultValue="1">
            <option value="1">Monday</option>
            <option value="0">Sunday</option>
            <option value="6">Saturday</option>
          </Select>
        )}
      </Field>
      <SubmitButton size="lg" pendingLabel="Creating workspace…" className="mt-1">
        Create workspace
      </SubmitButton>
    </ActionForm>
  );
}
