import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { Hero } from "@/components/marketing/hero";
import { Film } from "@/components/marketing/film";
import { Route, Stop } from "@/components/marketing/route";
import { Scatter } from "@/components/marketing/scatter";
import { TimerDemo } from "@/components/marketing/timer-demo";
import { Lanes, ShareDemo, TeamNow, WeekReview } from "@/components/marketing/day-demos";

export const metadata = {
  alternates: { canonical: "/" },
};

const SITE = process.env.NEXT_PUBLIC_APP_URL ?? "https://hourpath.vercel.app";

/**
 * Structured data for search engines: the product, who makes it, and the film
 * (so it can show as a video result with its poster). Keep "offers" in step
 * with the FAQ's pricing answer.
 */
const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE}/#org`,
      name: "HourPath",
      url: SITE,
      logo: `${SITE}/apple-icon.png`,
    },
    {
      "@type": "SoftwareApplication",
      name: "HourPath",
      url: SITE,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, Windows, macOS",
      description:
        "Time tracking for agencies and studios. Start a timer, pick the client, and every hour lands in the right timesheet, budget and client report.",
      publisher: { "@id": `${SITE}/#org` },
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD", description: "Free during early access" },
    },
    {
      "@type": "VideoObject",
      name: "HourPath: every hour has a path",
      description: "A tracked hour goes from the timer to the budget to the client's report, in 54 seconds.",
      thumbnailUrl: `${SITE}/film/hourpath-film-poster.jpg`,
      contentUrl: `${SITE}/film/hourpath-film.mp4`,
      uploadDate: "2026-12-03",
      duration: "PT54S",
      publisher: { "@id": `${SITE}/#org` },
    },
  ],
};

function Heading({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="max-w-[18ch] font-display text-[clamp(2.3rem,5vw,4.2rem)] font-[620] leading-[0.98] tracking-[-0.045em]">
      {children}
    </h2>
  );
}

function Lede({ children }: { children: React.ReactNode }) {
  return <p className="mt-6 max-w-[34rem] text-[17px] leading-relaxed text-muted">{children}</p>;
}

function Points({ items }: { items: string[] }) {
  return (
    <ul className="mt-8 grid max-w-[34rem] gap-3 text-[15px]">
      {items.map((t) => (
        <li key={t} className="flex gap-3">
          <Check className="mt-1 h-4 w-4 shrink-0 text-accent-text" strokeWidth={2.5} />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

const COMPARE: { row: string; hp: string | boolean; sheet: string | boolean; monitor: string | boolean }[] = [
  { row: "Live timer tied to client and project", hp: true, sheet: false, monitor: true },
  { row: "Budgets and deadlines per project", hp: true, sheet: "Manual formulas", monitor: "Often add-on" },
  { row: "Weekly timesheet approval", hp: true, sheet: false, monitor: true },
  { row: "Read-only client report links", hp: true, sheet: "Email attachments", monitor: "Varies" },
  { row: "Logging what you type or the sites you visit", hp: "Never", sheet: false, monitor: "Common" },
  { row: "Activity levels and app names", hp: "Optional, counts only", sheet: false, monitor: "Always on" },
  { row: "Screenshots", hp: "Off unless a workspace turns them on", sheet: false, monitor: "Often always-on" },
  { row: "Install required", hp: "No. Optional Windows and Mac apps", sheet: false, monitor: "Usually a desktop agent" },
];

function Cell({ v }: { v: string | boolean }) {
  if (v === true) return <Check className="mx-auto h-4 w-4 text-accent-text" aria-label="Yes" strokeWidth={2.5} />;
  if (v === false) return <Minus className="mx-auto h-4 w-4 text-subtle" aria-label="No" />;
  return <span className="text-[13px]">{v}</span>;
}

const FAQ = [
  ["Do I need to install anything?", "No. HourPath runs in the browser on desktop and mobile. If your team wants the timer next to the clock, or screenshots and activity levels that keep working while you're in other apps, there are optional apps for Windows and Mac."],
  [
    "Can HourPath take screenshots of my team?",
    "Only if a workspace admin turns screenshots on, and only while that person's timer is running. In the browser, each person shares their screen through the browser's own prompt. In the Windows and Mac apps, the app shows what it records before tracking starts. Either way, people see every screenshot of themselves and can delete any 10-minute block if the workspace allows it.",
  ],
  ["What happens if I close the tab while a timer runs?", "Nothing is lost. The timer lives on our server, not in your tab. Reopen HourPath on any device and it's still running."],
  ["Can a client see other clients' work?", "No. Each client link is scoped to one client or project and a date range, with an unguessable address, an optional password and an expiry date. You can revoke it at any time."],
  ["Who can see hourly rates?", "Owners, admins and project managers. Employees and freelancers never see rates or amounts, and client links only show amounts if you switch that on."],
  ["How do I get my data out?", "Every report exports to CSV and PDF, and owners can download the whole workspace as an encrypted backup that only HourPath can open. If you delete a workspace and come back later, restore it from that file in a minute."],
  ["How do people join, and who decides their role?", "Whoever runs the workspace invites people by email and picks their role: admin, project manager, team lead, employee, freelancer or client viewer. Nobody chooses their own role, and it can be changed or removed at any time."],
  ["Is it really free?", "Yes, during early access. Before any paid plan starts we'll tell workspace owners at least 60 days ahead, and nothing will be charged without you choosing a plan."],
];

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA).replace(/</g, "\\u003c") }} />
      <Route>
        <Hero />

        <Stop time="08:59" id="film">
          <div className="grid gap-10">
            <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-end">
              <div>
                <Heading>One minute, one hour, one path.</Heading>
                <Lede>Watch a tracked hour go from the timer to the budget to the client&apos;s report. Then try it on your own work.</Lede>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/signup" className="inline-flex h-12 items-center justify-center rounded-2xl bg-[var(--ink-950)] px-6 text-[15px] font-medium text-[var(--ink-50)] transition hover:opacity-90 active:scale-[0.98]">
                  Try HourPath
                </Link>
                <Link href="/download" className="inline-flex h-12 items-center justify-center rounded-2xl border border-line-strong px-5 text-[15px] font-medium transition hover:bg-[var(--bg-sunken)]">
                  Get the desktop app
                </Link>
              </div>
            </div>
            <Film />
          </div>
        </Stop>

        <Stop time="09:00" id="day">
          <div className="grid grid-cols-1 items-center gap-14 pb-10 lg:grid-cols-2">
            <div>
              <Heading>Time scatters before lunch.</Heading>
              <Lede>
                A spreadsheet, a calendar block, a message asking how long the logo took, and a guess on the invoice. HourPath gives every hour one place to live, tied to
                a client and a project from the moment it starts.
              </Lede>
            </div>
            <Scatter />
          </div>
        </Stop>

        <Stop time="09:02">
          <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div>
              <Heading>Start the timer. Forget about it.</Heading>
              <Lede>Type what you&apos;re doing, pick the project, press start. Try it right here.</Lede>
              <Points
                items={[
                  "The timer runs on our server, so a refresh, a crash or a dead laptop doesn't lose it.",
                  "One timer at a time, and entries can't overlap. The database enforces both.",
                  "Forgot to start it? Add the time afterwards in a few seconds.",
                ]}
              />
            </div>
            <TimerDemo />
          </div>
        </Stop>

        <Stop time="11:40">
          <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <div className="lg:col-start-1 lg:row-start-1">
              <Lanes />
            </div>
            <div className="lg:col-start-2 lg:row-start-1">
              <Heading>Switch clients without losing the thread.</Heading>
              <Lede>
                Every switch closes one entry and opens the next. Your day becomes a clean line across projects, and each project quietly counts down its budget.
              </Lede>
              <Points items={["Hour or money budgets, with warnings before you go over.", "Rates per project, per person, or one default.", "Deadlines that show up where the work happens."]} />
            </div>
          </div>
        </Stop>

        <Stop time="14:15">
          <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div>
              <Heading>See who&apos;s on what. Nothing more.</Heading>
              <Lede>Leads get a live view of the team&apos;s timers and the week so far. It answers &ldquo;where are we?&rdquo; without a status meeting, and without watching anyone.</Lede>
            </div>
            <TeamNow />
          </div>
        </Stop>

        <Stop time="Friday 16:00">
          <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <div className="lg:col-start-1 lg:row-start-1">
              <WeekReview />
            </div>
            <div className="lg:col-start-2 lg:row-start-1">
              <Heading>Close the week in one pass.</Heading>
              <Lede>People submit their week. A lead approves it, and approved weeks lock so the numbers you invoice from stop moving.</Lede>
              <Points items={["Day, week and month views, for you or the whole team.", "Billable and non-billable kept apart everywhere.", "Reports by client, project, person, task or week, exported to CSV or PDF."]} />
            </div>
          </div>
        </Stop>

        <Stop time="Friday 16:30" id="clients" tone="ink" className="pb-28">
          <div className="grid gap-12">
            <div className="max-w-3xl">
              <Heading>Send the client their hours, not a spreadsheet.</Heading>
              <Lede>
                Create a read-only link for one client. Choose the dates, what they can see, add a password and an expiry date. It stays live as the week fills in, and you can revoke it in
                one click.
              </Lede>
            </div>
            <ShareDemo />
          </div>
        </Stop>

        <Stop time="Always" id="trust">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <div>
              <Heading>Visibility, not surveillance.</Heading>
              <Lede>
                HourPath records what people choose to track. It never logs what you type or the sites you visit. Screenshots, activity levels and app names are off by default, set
                per workspace, shown to the person being tracked, and only collected while their timer runs.
              </Lede>
              <p className="mt-6 text-[14px] text-muted">
                Every workspace is isolated at the database level, permissions are checked on the server, and sensitive changes are written to an activity log.
              </p>
            </div>
            <div className="overflow-x-auto rounded-[22px] border border-line bg-raised">
              <table className="w-full min-w-[560px] text-[14px]">
                <caption className="sr-only">How HourPath compares with spreadsheets and monitoring-first trackers</caption>
                <thead>
                  <tr className="border-b border-line text-[13px]">
                    <th className="px-5 py-3.5 text-left font-medium text-muted" scope="col"><span className="sr-only">Feature</span></th>
                    <th className="px-4 py-3.5 text-center font-semibold" scope="col">HourPath</th>
                    <th className="px-4 py-3.5 text-center font-medium text-muted" scope="col">Spreadsheets</th>
                    <th className="px-4 py-3.5 text-center font-medium text-muted" scope="col">Monitoring-first trackers</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARE.map((r) => (
                    <tr key={r.row} className="border-b border-line last:border-b-0">
                      <th scope="row" className="px-5 py-3.5 text-left font-normal">{r.row}</th>
                      <td className="bg-[color-mix(in_oklab,var(--accent)_8%,transparent)] px-4 py-3.5 text-center font-medium"><Cell v={r.hp} /></td>
                      <td className="px-4 py-3.5 text-center text-muted"><Cell v={r.sheet} /></td>
                      <td className="px-4 py-3.5 text-center text-muted"><Cell v={r.monitor} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Stop>

        <Stop time="Today" id="pricing">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start">
            <div>
              <Heading>Free while we build it with you.</Heading>
              <Lede>HourPath is in early access. Every feature is included, for teams of any size, at no cost.</Lede>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-[22px] border-2 border-fg bg-raised p-6">
                <p className="text-[15px] font-medium">Early access</p>
                <p className="mt-3 font-display text-[56px] font-semibold leading-none tracking-[-0.05em]">$0</p>
                <p className="mt-2 text-[14px] text-muted">Unlimited people, clients and projects.</p>
                <Link href="/signup" className="mt-6 flex h-11 items-center justify-center rounded-xl bg-fg text-[15px] font-medium text-bg transition hover:opacity-90">
                  Create your workspace
                </Link>
                <ul className="mt-6 grid gap-2.5 text-[14px]">
                  {["Live timer and manual entries", "Timesheets with approvals", "Budgets, rates and reports", "CSV and PDF export", "Client report links", "Roles for every kind of teammate"].map((t) => (
                    <li key={t} className="flex gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" strokeWidth={2.5} />{t}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-[22px] border border-line p-6">
                <p className="text-[15px] font-medium">After early access</p>
                <p className="mt-3 text-[14px] leading-relaxed text-muted">
                  Paid plans will be priced per active person. Owners will hear about pricing at least 60 days before it applies, and nothing is charged until you pick a plan.
                </p>
                <ul className="mt-6 grid gap-2.5 text-[14px] text-muted">
                  {["No card needed now", "Keep your data if you leave", "Encrypted backups of everything"].map((t) => (
                    <li key={t} className="flex gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />{t}</li>
                  ))}
                </ul>
                <p className="mt-6 border-t border-line pt-4 text-[13px] text-subtle">No per-feature upsells for screenshots or monitoring.</p>
              </div>
            </div>
          </div>
        </Stop>

        <Stop time="Questions" id="faq">
          <div className="grid grid-cols-1 gap-12 pb-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <Heading>Before you start.</Heading>
            <div className="divide-y divide-[var(--line)] border-y border-line">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group py-1">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-[16px] font-medium [&::-webkit-details-marker]:hidden">
                    {q}
                    <span className="relative h-4 w-4 shrink-0" aria-hidden>
                      <span className="absolute left-0 top-1/2 h-[2px] w-4 -translate-y-1/2 bg-fg" />
                      <span className="absolute left-1/2 top-0 h-4 w-[2px] -translate-x-1/2 bg-fg transition-transform duration-300 group-open:scale-y-0" />
                    </span>
                  </summary>
                  <p className="max-w-[60ch] pb-5 text-[15px] leading-relaxed text-muted">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </Stop>
      </Route>

      <section className="relative overflow-hidden bg-[var(--signal-500)] text-[var(--ink-950)]" aria-labelledby="cta-title">
        <div className="mx-auto flex max-w-[1280px] flex-col items-start gap-8 px-5 py-24 sm:px-8 md:pl-[104px] lg:flex-row lg:items-end lg:justify-between">
          <h2 id="cta-title" className="max-w-[14ch] font-display text-[clamp(2.6rem,6.5vw,5.6rem)] font-[620] leading-[0.95] tracking-[-0.05em]">
            Give tomorrow&apos;s hours a path.
          </h2>
          <div className="grid gap-3">
            <Link href="/signup" className="inline-flex h-14 items-center justify-center rounded-2xl bg-[var(--ink-950)] px-8 text-[16px] font-medium text-[var(--ink-50)] transition hover:opacity-90 active:scale-[0.98]">
              Start tracking free
            </Link>
            <p className="text-[13px] text-[color-mix(in_oklab,var(--ink-950)_70%,transparent)]">
              Set up in about a minute. Prefer an app?{" "}
              <Link href="/download" className="font-medium underline underline-offset-4">Get it for Windows or Mac</Link>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
