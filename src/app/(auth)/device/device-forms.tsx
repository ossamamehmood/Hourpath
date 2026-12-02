"use client";
import { useState } from "react";
import { CircleCheck, Laptop } from "lucide-react";
import { ActionForm } from "@/components/ui/form";
import { Input } from "@/components/ui/field";
import { Button, SubmitButton } from "@/components/ui/button";
import { decideDeviceAction } from "@/app/app/actions";

export function DeviceCodeEntry({ initial, expired }: { initial: string; expired: boolean }) {
  return (
    // A plain GET form: the page reloads with ?code=, so it works without JavaScript.
    <form method="get" action="/device" className="grid gap-4">
      {expired && (
        <p role="alert" className="rounded-[10px] border border-line bg-sunken px-3 py-2.5 text-[13px]">
          That code has expired or was already used. Start again in the app to get a new one.
        </p>
      )}
      <div className="grid gap-1.5">
        <label htmlFor="code" className="text-[13px] font-medium">Code from the app</label>
        <Input
          id="code"
          name="code"
          defaultValue={expired ? "" : initial}
          required
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="ABCD-EFGH"
          maxLength={9}
          className="h-12! text-center font-mono text-[22px] uppercase tracking-[0.2em]"
        />
      </div>
      <Button type="submit" size="lg">Continue</Button>
    </form>
  );
}

export function DeviceApprove({ code, deviceName, platform, email }: { code: string; deviceName: string; platform: string; email: string }) {
  const [done, setDone] = useState<null | { approved: boolean }>(null);
  if (done) {
    return (
      <div role="status">
        <CircleCheck className="h-9 w-9 text-success" aria-hidden />
        <h1 className="mt-4 font-display text-[30px] font-semibold leading-tight">
          {done.approved ? "You're signed in" : "Sign-in declined"}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {done.approved
            ? `${deviceName} is now signed in as ${email}. Head back to the app; it picks this up in a few seconds. You can close this tab.`
            : "The app wasn't signed in. If you didn't start this, you don't need to do anything else."}
        </p>
      </div>
    );
  }
  return (
    <>
      <h1 className="font-display text-[34px] font-semibold leading-tight">Sign in this device?</h1>
      <p className="mt-2 text-sm text-muted">Check the code matches what the app shows before you approve.</p>
      <div className="my-8 rounded-[14px] border border-line bg-raised p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-sunken">
            <Laptop className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium">{deviceName}</p>
            <p className="text-[13px] text-muted">HourPath for {platform}</p>
          </div>
        </div>
        <p className="mt-5 text-center font-mono text-[26px] tracking-[0.2em]" aria-label={`Code ${code.split("").join(" ")}`}>{code}</p>
        <p className="mt-4 text-[13px] text-muted">
          It will track time as <span className="text-fg">{email}</span>, and follow each workspace&apos;s tracking settings.
        </p>
      </div>
      <ActionForm
        action={decideDeviceAction}
        toastSuccess={false}
        onSuccess={(s) => setDone({ approved: Boolean(s.data?.approved) })}
        className="grid-cols-2"
      >
        <input type="hidden" name="code" value={code} />
        <SubmitButton name="decision" value="deny" variant="secondary" size="lg">Decline</SubmitButton>
        <SubmitButton name="decision" value="approve" size="lg" pendingLabel="Approving…">Approve</SubmitButton>
      </ActionForm>
    </>
  );
}
