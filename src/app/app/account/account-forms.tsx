"use client";
import { useTransition } from "react";
import { useTimeZones } from "@/lib/use-client-value";
import { ActionForm } from "@/components/ui/form";
import { Field, Input, Select } from "@/components/ui/field";
import { Button, SubmitButton } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { ThemeToggle } from "@/components/theme";
import { changePasswordAction, deleteAccountAction, signOutEverywhereAction, updateProfileAction } from "@/app/app/actions";

export function AccountForms({ user }: { user: { name: string; timezone: string; theme: string } }) {
  const zones = useTimeZones(user.timezone);
  const [pending, start] = useTransition();
  const { toast } = useToast();
  return (
    <>
      <Panel>
        <PanelHeader title="Profile" />
        <div className="px-5 pb-5">
          <ActionForm action={updateProfileAction}>
            <Field label="Name" name="name">
              {(p) => <Input {...p} name="name" defaultValue={user.name} required maxLength={80} />}
            </Field>
            <Field label="Your time zone" name="timezone" hint="Used for greetings and your own views. Workspace reports use the workspace's zone.">
              {(p) => (
                <Select {...p} name="timezone" defaultValue={user.timezone}>
                  {zones.map((z) => (
                    <option key={z} value={z}>{z.replace(/_/g, " ")}</option>
                  ))}
                </Select>
              )}
            </Field>
            <input type="hidden" name="theme" value={user.theme} />
            <div className="flex items-center gap-3 text-sm">
              <span className="font-medium">Theme</span>
              <ThemeToggle />
            </div>
            <div><SubmitButton pendingLabel="Saving…">Save profile</SubmitButton></div>
          </ActionForm>
        </div>
      </Panel>
      <Panel>
        <PanelHeader title="Password" description="Changing it signs you out on other devices." />
        <div className="px-5 pb-5">
          <ActionForm action={changePasswordAction} resetOnSuccess>
            <Field label="Current password" name="current">
              {(p) => <Input {...p} type="password" name="current" autoComplete="current-password" required />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="New password" name="next" hint="At least 10 characters.">
                {(p) => <Input {...p} type="password" name="next" autoComplete="new-password" required />}
              </Field>
              <Field label="Confirm new password" name="confirm">
                {(p) => <Input {...p} type="password" name="confirm" autoComplete="new-password" required />}
              </Field>
            </div>
            <div><SubmitButton pendingLabel="Saving…">Change password</SubmitButton></div>
          </ActionForm>
        </div>
      </Panel>
      <Panel>
        <PanelHeader
          title="Sessions"
          description="Signed in on a shared or lost device? Sign out everywhere except here."
          action={
            <Button
              variant="secondary"
              size="sm"
              loading={pending}
              onClick={() =>
                start(async () => {
                  const r = await signOutEverywhereAction();
                  toast(r.ok ? { tone: "success", title: r.message ?? "Done" } : { tone: "error", title: r.error ?? "Failed" });
                })
              }
            >
              Sign out other devices
            </Button>
          }
        />
      </Panel>
      <Panel className="border-[color-mix(in_oklab,var(--danger)_35%,transparent)]">
        <PanelHeader
          title="Delete account"
          description="Removes your name, email, password, sessions and captures. Time you logged in shared workspaces stays with those workspaces as 'Deleted user'. Workspaces you own alone are deleted."
        />
        <div className="px-5 pb-5">
          <ActionForm action={deleteAccountAction}>
            <Field label="Enter your password to confirm" name="password">
              {(p) => <Input {...p} type="password" name="password" autoComplete="current-password" required className="max-w-xs" />}
            </Field>
            <div><SubmitButton variant="danger" pendingLabel="Deleting…">Delete my account</SubmitButton></div>
          </ActionForm>
        </div>
      </Panel>
    </>
  );
}
