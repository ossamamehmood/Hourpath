import { ButtonLink } from "@/components/ui/button";
import { getSessionUser } from "@/server/auth/session";
import { withSystem } from "@/server/db/context";
import { findInvitation } from "@/server/services/workspace";
import { ROLE_HINT, ROLE_LABEL } from "@/lib/roles";
import { AcceptInviteForm } from "../../forms";
import { logoutAction } from "../../actions";
import { serverNow } from "@/server/clock";

export const metadata = { title: "Invitation", robots: { index: false } };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const inv = await withSystem((tx) => findInvitation(tx, token));
  const user = await getSessionUser();
  const invalid = !inv || inv.revoked_at || inv.accepted_at || new Date(inv.expires_at).getTime() < serverNow();
  if (invalid) {
    return (
      <>
        <h1 className="font-display text-[34px] font-semibold leading-tight">This invitation isn&apos;t valid</h1>
        <p className="mb-8 mt-2 text-sm text-muted">It may have expired, been used, or been withdrawn. Ask your workspace admin to send a new one.</p>
        <ButtonLink href={user ? "/app" : "/login"} variant="secondary">{user ? "Go to HourPath" : "Sign in"}</ButtonLink>
      </>
    );
  }
  return (
    <>
      <p className="eyebrow mb-3">Invitation</p>
      <h1 className="font-display text-[34px] font-semibold leading-tight">Join {inv.workspace_name}</h1>
      <p className="mb-8 mt-2 text-sm text-muted">
        {inv.inviter_name} invited <span className="text-fg">{inv.email}</span> as {ROLE_LABEL[inv.role].toLowerCase()}.
      </p>
      <p className="-mt-5 mb-8 rounded-xl border border-line bg-sunken p-3 text-xs text-muted">
        {ROLE_HINT[inv.role]} Your role is set by the workspace and can be changed by its admin later.
      </p>
      {!user ? (
        <div className="grid gap-3">
          <ButtonLink href={`/signup?invite=${token}`} size="lg">Create account and join</ButtonLink>
          <ButtonLink href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} variant="secondary" size="lg">I already have an account</ButtonLink>
        </div>
      ) : user.email === inv.email ? (
        <AcceptInviteForm token={token} />
      ) : (
        <div className="grid gap-3 text-sm">
          <p className="rounded-xl border border-line bg-sunken p-4 text-muted">
            You&apos;re signed in as <span className="text-fg">{user.email}</span>. This invitation is for <span className="text-fg">{inv.email}</span>.
          </p>
          <form action={logoutAction}>
            <button className="text-sm font-medium underline underline-offset-4">Sign out and switch account</button>
          </form>
        </div>
      )}
    </>
  );
}
