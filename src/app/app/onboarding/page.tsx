import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { requireUser } from "@/server/auth/session";
import { myWorkspaces } from "@/server/pages/context";
import { OnboardingForm } from "./onboarding-form";

export const metadata = { title: "Set up your workspace" };

export default async function OnboardingPage({ searchParams }: PageProps<"/app/onboarding">) {
  const user = await requireUser("/app/onboarding");
  const list = await myWorkspaces(user.id);
  const { new: isNew } = await searchParams;
  if (list.length && !isNew) redirect(`/app/${list[0].slug}`);
  const first = user.name.split(" ")[0];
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
          <p className="eyebrow">Step 1 of 2 · Workspace</p>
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
        </section>
        <section className="rounded-2xl border border-line bg-raised p-6 shadow-2 sm:p-8">
          <OnboardingForm suggestedName={`${first}'s Studio`} />
        </section>
      </main>
    </div>
  );
}
