import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { requireUser } from "@/server/auth/session";
import { myWorkspaces } from "@/server/pages/context";
import { AvatarUploader } from "@/components/app/avatar-uploader";
import { OnboardingForm } from "./onboarding-form";
import { OnboardingChoice } from "./onboarding-choice";
import { PendingInvites } from "@/components/app/pending-invites";
import { RestoreBackup } from "@/components/app/restore-backup";
import { withSystem } from "@/server/db/context";
import { myPendingInvitations } from "@/server/services/workspace";
import { isEmailConfigured } from "@/server/email";
import { ResendVerificationForm } from "@/app/(auth)/forms";

export const metadata = { title: "Set up your workspace" };

export default async function OnboardingPage({ searchParams }: PageProps<"/app/onboarding">) {
  const user = await requireUser("/app/onboarding");
  const list = await myWorkspaces(user.id);
  const { new: isNew } = await searchParams;
  if (list.length && !isNew) redirect(`/app/${list[0].slug}`);
  const first = user.name.split(" ")[0];
  const verified = user.emailVerified || !isEmailConfigured();
  const invites = verified ? await withSystem((tx) => myPendingInvitations(tx, user.email)) : [];
  const joinPanel = (
    <div className="grid gap-5">
      {invites.length > 0 ? (
        <>
          <p className="text-sm text-muted">You have {invites.length === 1 ? "an invitation" : `${invites.length} invitations`} waiting.</p>
          <PendingInvites
            invites={invites.map((i) => ({ id: i.id, workspace: i.workspace_name, role: i.role, clientName: i.client_name, inviter: i.inviter_name }))}
          />
        </>
      ) : (
        <div className="grid gap-3 text-sm">
          <p className="font-medium">You join a team by invitation.</p>
          <p className="text-muted">
            Ask the person who runs the workspace to invite <span className="font-medium text-fg">{user.email}</span> from their Team page. They pick your role
            (employee, freelancer, client viewer and so on), so you don&apos;t have to choose one here.
          </p>
          <p className="text-muted">The invitation shows up right here and in your inbox. Come back to this page, or open the link in the email.</p>
        </div>
      )}
      {!verified && (
        <div className="grid gap-3 rounded-2xl border border-line bg-sunken p-4 text-sm">
          <p className="text-muted">Confirm your email first. Invitations sent to it show here once it&apos;s confirmed.</p>
          <ResendVerificationForm />
        </div>
      )}
    </div>
  );
  return (
    <div className="min-h-dvh bg-bg">
      <header className="flex items-center justify-between px-6 py-5 sm:px-10">
        <Logo className="text-[15px]" />
        {list.length > 0 && (
          <Link href={`/app/${list[0].slug}`} className="text-sm text-muted hover:text-fg">
            Cancel
          </Link>
        )}
      </header>
      <main id="main" className="mx-auto grid max-w-5xl gap-12 px-6 pb-20 pt-6 sm:px-10 lg:grid-cols-[1fr_440px] lg:pt-16">
        <section>
          <p className="eyebrow">Getting started</p>
          <h1 className="mt-3 font-display text-[44px] font-semibold leading-[1.02] md:text-[56px]">
            {list.length ? "A new workspace." : `Welcome, ${first}.`}
            <br />
            <span className="text-subtle">Let&apos;s give your hours a home.</span>
          </h1>
          <ol className="mt-10 grid max-w-md gap-5 text-sm">
            {[
              ["Create the workspace", "Your team, clients and projects live here. You can make more later."],
              ["Add a client and a project", "Rates and budgets are optional. Start simple."],
              ["Start the timer", "Or add time by hand. Invite your team when you're ready."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border text-xs font-semibold ${i === 0 ? "border-transparent bg-signal text-ink-950" : "border-line-strong text-subtle"}`}>
                  {i + 1}
                </span>
                <span>
                  <span className="block font-medium">{t}</span>
                  <span className="text-muted">{d}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-10 max-w-md rounded-2xl border border-line bg-raised p-5">
            <p className="text-sm font-medium">Your photo (optional)</p>
            <p className="mb-4 mt-0.5 text-xs text-muted">Teammates see it next to your time. You can change it later in Account.</p>
            <AvatarUploader userId={user.id} name={user.name} version={user.avatarVersion} size={56} />
          </div>
        </section>
        <section className="rounded-2xl border border-line bg-raised p-6 shadow-2 sm:p-8">
          <OnboardingChoice
            initial={invites.length ? "join" : "create"}
            create={
              <div className="grid gap-6">
                <OnboardingForm suggestedName={`${first}'s Studio`} />
                <RestoreBackup />
              </div>
            }
            join={joinPanel}
          />
        </section>
      </main>
    </div>
  );
}
