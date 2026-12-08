import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth/session";
import { withSystem } from "@/server/db/context";
import { findInvitation } from "@/server/services/workspace";
import { SignupForm } from "../forms";

export const metadata = { title: "Create your account" };

export default async function SignupPage({ searchParams }: PageProps<"/signup">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const invite = typeof sp.invite === "string" ? sp.invite : undefined;
  if (await getSessionUser()) redirect(invite && /^[A-Za-z0-9_-]{20,100}$/.test(invite) ? `/invite/${invite}` : "/app");
  const inv = invite ? await withSystem((tx) => findInvitation(tx, invite)) : null;
  return (
    <>
      <h1 className="font-display text-[34px] font-semibold leading-tight">
        {inv ? `Join ${inv.workspace_name}` : "Start tracking in a minute"}
      </h1>
      <p className="mb-8 mt-2 text-sm text-muted">
        {inv ? `${inv.inviter_name} invited you to HourPath.` : "Free while HourPath is in early access. No card needed."}
      </p>
      <SignupForm next={next} invite={inv && !inv.accepted_at && !inv.revoked_at ? invite : undefined} email={inv?.email} />
      <p className="mt-8 text-sm text-muted">
        Already have an account?{" "}
        <Link href={`/login${invite ? `?next=${encodeURIComponent(`/invite/${invite}`)}` : ""}`} className="font-medium text-fg underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </>
  );
}
