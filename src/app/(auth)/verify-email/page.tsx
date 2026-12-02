import { ButtonLink } from "@/components/ui/button";
import { verifyEmail } from "@/server/services/auth";
import { getSessionUser } from "@/server/auth/session";
import { ResendVerificationForm } from "../forms";

export const metadata = { title: "Confirm your email" };

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const { token } = await searchParams;
  const user = await getSessionUser();
  if (typeof token === "string" && token) {
    const ok = await verifyEmail(token);
    return (
      <>
        <h1 className="font-display text-[34px] font-semibold leading-tight">{ok ? "Email confirmed" : "That link didn't work"}</h1>
        <p className="mb-8 mt-2 text-sm text-muted">
          {ok ? "Thanks. Your account is fully set up." : "It may have expired or already been used. You can request a fresh one."}
        </p>
        {ok ? <ButtonLink href="/app" size="lg">Open HourPath</ButtonLink> : user ? <ResendVerificationForm /> : <ButtonLink href="/login">Sign in</ButtonLink>}
      </>
    );
  }
  return (
    <>
      <h1 className="font-display text-[34px] font-semibold leading-tight">Confirm your email</h1>
      <p className="mb-8 mt-2 text-sm text-muted">
        {user ? `We sent a link to ${user.email}. Open it on any device.` : "Open the link from your confirmation email."}
      </p>
      {user && !user.emailVerified && <ResendVerificationForm />}
    </>
  );
}
