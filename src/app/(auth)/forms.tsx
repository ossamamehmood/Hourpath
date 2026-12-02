"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ActionForm } from "@/components/ui/form";
import { Field, Input, Checkbox } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { forgotAction, loginAction, resetAction, signupAction, acceptInviteAction, resendVerificationAction } from "./actions";

function PasswordInput(props: React.ComponentProps<typeof Input>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="pr-16" />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs font-medium text-subtle hover:text-fg"
        aria-label={show ? "Hide password" : "Show password"}
      >
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  return (
    <ActionForm action={loginAction}>
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Work email" name="email">
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" required autoFocus />}
      </Field>
      <Field label="Password" name="password">
        {(p) => <PasswordInput {...p} name="password" autoComplete="current-password" required />}
      </Field>
      <div className="-mt-1 flex justify-end">
        <Link href="/forgot-password" className="text-[13px] text-muted underline-offset-4 hover:text-fg hover:underline">
          Forgot your password?
        </Link>
      </div>
      <SubmitButton size="lg" pendingLabel="Signing in…">Sign in</SubmitButton>
    </ActionForm>
  );
}

export function SignupForm({ next, invite, email }: { next?: string; invite?: string; email?: string }) {
  const [tz, setTz] = useState("UTC");
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"), []);
  return (
    <ActionForm action={signupAction}>
      <input type="hidden" name="next" value={next ?? ""} />
      <input type="hidden" name="invite" value={invite ?? ""} />
      <input type="hidden" name="timezone" value={tz} />
      <Field label="Your name" name="name">
        {(p) => <Input {...p} name="name" autoComplete="name" required autoFocus />}
      </Field>
      <Field label="Work email" name="email">
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" defaultValue={email} readOnly={Boolean(email)} required />}
      </Field>
      <Field label="Password" name="password" hint="At least 10 characters. A short phrase works well.">
        {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" minLength={10} required />}
      </Field>
      <Checkbox
        name="terms"
        label={
          <span className="font-normal text-muted">
            I agree to the <Link href="/terms" className="text-fg underline underline-offset-2">Terms</Link> and{" "}
            <Link href="/privacy" className="text-fg underline underline-offset-2">Privacy Policy</Link>.
          </span>
        }
      />
      <SubmitButton size="lg" pendingLabel="Creating your account…">Create account</SubmitButton>
    </ActionForm>
  );
}

export function ForgotForm() {
  return (
    <ActionForm action={forgotAction} toastSuccess={false}>
      {(state) =>
        state.ok ? (
          <div className="rounded-xl border border-line bg-sunken p-4 text-sm">
            <p className="font-medium">Check your inbox.</p>
            <p className="mt-1 text-muted">{state.message} The link works for one hour.</p>
            {typeof state.data?.devLink === "string" && (
              <p className="mt-3 break-all text-xs text-subtle">
                Development mode (no email service): <a className="underline" href={state.data.devLink}>open the reset link</a>
              </p>
            )}
          </div>
        ) : (
          <>
            <Field label="Work email" name="email">
              {(p) => <Input {...p} name="email" type="email" autoComplete="email" required autoFocus />}
            </Field>
            <SubmitButton size="lg" pendingLabel="Sending…">Send reset link</SubmitButton>
          </>
        )
      }
    </ActionForm>
  );
}

export function ResetForm({ token }: { token: string }) {
  return (
    <ActionForm action={resetAction}>
      <input type="hidden" name="token" value={token} />
      <Field label="New password" name="password" hint="At least 10 characters.">
        {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" required autoFocus />}
      </Field>
      <Field label="Confirm new password" name="confirm">
        {(p) => <PasswordInput {...p} name="confirm" autoComplete="new-password" required />}
      </Field>
      <SubmitButton size="lg" pendingLabel="Saving…">Set new password</SubmitButton>
    </ActionForm>
  );
}

export function AcceptInviteForm({ token }: { token: string }) {
  return (
    <ActionForm action={acceptInviteAction}>
      <input type="hidden" name="token" value={token} />
      <SubmitButton size="lg" pendingLabel="Joining…">Accept and join</SubmitButton>
    </ActionForm>
  );
}

export function ResendVerificationForm() {
  return (
    <ActionForm action={async (prev) => resendVerificationAction(prev)} className="gap-2">
      <SubmitButton variant="secondary" pendingLabel="Sending…">Send a new link</SubmitButton>
    </ActionForm>
  );
}
