import Link from "next/link";
import { ArrowUpRight, CalendarCheck2, Clock3, FolderKanban, GalleryHorizontalEnd, MessageSquareText, Receipt, Sparkles, Users } from "lucide-react";
import type { portalOverview } from "@/server/services/client-portal";
import { PROJECT_COLOR_VAR, dayLabel, duration, money, relative } from "@/lib/format";
import { Avatar, EmptyState, Panel, PanelHeader, ProjectDot } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { CountUp, GrowBar, PortalBars, Reveal, WeekDecision } from "@/components/portal/portal-ui";

type Overview = Awaited<ReturnType<typeof portalOverview>>;

/** What a client viewer sees on the dashboard: their work, live, in one place. */
export function ClientPortal({ ws, workspaceName, currency, firstName, data }: { ws: string; workspaceName: string; currency: string; firstName: string; data: Overview }) {
  const { totals, amounts } = data;
  const live = data.people.filter((p) => p.running);
  const thisWeek = data.decisions.find((d) => d.week_start === data.weekStart) ?? null;
  const lastAt = data.recent[0]?.ended_at ?? data.recent[0]?.started_at ?? null;
  const timeline = (day: string, member: string) => `/app/${ws}/timeline?date=${day}&member=${member}`;

  const tiles = [
    { label: "This month", value: <CountUp value={totals.monthSeconds} kind="duration" />, sub: amounts ? <>{money(totals.monthCents, currency)} billed</> : "Hours on your projects", icon: CalendarCheck2, tint: "var(--signal-500)" },
    amounts
      ? { label: "Billed to date", value: <CountUp value={totals.billedCents} kind="money" currency={currency} />, sub: `Across ${data.projects.length} project${data.projects.length === 1 ? "" : "s"}`, icon: Receipt, tint: "var(--tide-400)" }
      : { label: "Billable hours", value: <CountUp value={totals.billableSeconds} kind="duration" />, sub: "All time", icon: Receipt, tint: "var(--tide-400)" },
    { label: "All time", value: <CountUp value={totals.allSeconds} kind="duration" />, sub: "Tracked for you", icon: Clock3, tint: "var(--amber-500)" },
    {
      label: "People on your work",
      value: <CountUp value={data.people.length} kind="int" />,
      sub: data.openRequests ? `${data.openRequests} removal request${data.openRequests === 1 ? "" : "s"} open` : live.length ? `${live.length} working now` : "Nobody tracking right now",
      icon: Users,
      tint: "var(--sky-500)",
    },
  ];

  return (
    <div className="grid gap-6">
      <Reveal as="section" className="portal-hero rounded-[1.5rem] px-6 py-7 shadow-3 sm:px-9 sm:py-9">
        <div className="portal-sheen" aria-hidden />
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-end">
          <div>
            <p className="flex items-center gap-2 text-[13px] text-[#d7f59a]">
              <Sparkles className="h-4 w-4" aria-hidden />
              Hi {firstName}, here&apos;s your work with {workspaceName}
            </p>
            <h1 className="mt-3 font-display text-[clamp(2rem,4.6vw,3.25rem)] font-semibold leading-[1.02] tracking-[-0.035em] text-white">{data.client.name}</h1>
            <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-white/75">
              {live.length > 0 ? (
                <>
                  <span className="live-dot" aria-hidden />
                  <span>
                    <span className="font-medium text-white">{live.map((p) => p.name.split(" ")[0]).slice(0, 3).join(", ")}</span>
                    {live.length > 3 ? ` and ${live.length - 3} more` : ""} {live.length === 1 ? "is" : "are"} working on your projects right now
                  </span>
                </>
              ) : lastAt ? (
                `Last worked on ${relative(lastAt)}`
              ) : (
                "No time tracked for you yet. It shows up here the moment someone starts."
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <ButtonLink href={`/app/${ws}/timesheets`} variant="accent" size="md">
                Review this week
              </ButtonLink>
              <ButtonLink href={`/app/${ws}/timeline`} variant="secondary" size="md" className="border-white/25 bg-white/10 text-white shadow-none hover:border-white/50">
                <GalleryHorizontalEnd className="h-4 w-4" aria-hidden />
                Open the timeline
              </ButtonLink>
            </div>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/[0.07] p-5 backdrop-blur-sm">
            <p className="text-[13px] text-white/70">This week, from {dayLabel(data.weekStart, { month: "short", day: "numeric" })}</p>
            <p className="mt-1 font-display text-[clamp(2.4rem,5vw,3.5rem)] font-semibold leading-none tracking-[-0.04em] text-[#e0fd8c]">
              <CountUp value={totals.weekSeconds} kind="duration" />
            </p>
            {amounts && <p className="mt-2 text-sm text-white/75">{money(totals.weekCents, currency)} so far</p>}
            <div className="mt-4 border-t border-white/15 pt-4">
              <WeekDecision slug={ws} weekStart={data.weekStart} decision={thisWeek} hasTime={totals.weekSeconds > 0} tone="dark" />
            </div>
          </div>
        </div>
      </Reveal>

      <section aria-label="Totals" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tiles.map((t, i) => (
          <Reveal key={t.label} delay={0.06 * i} className="portal-tile p-5" style={{ ["--tint" as string]: t.tint }}>
            <span className="portal-icon" aria-hidden>
              <t.icon className="h-[18px] w-[18px]" />
            </span>
            <p className="mt-4 text-[13px] text-muted">{t.label}</p>
            <p className="mt-1 truncate font-display text-[clamp(1.4rem,2.4vw,1.85rem)] font-semibold tracking-[-0.03em]">{t.value}</p>
            <p className="mt-1 truncate text-xs text-muted">{t.sub}</p>
          </Reveal>
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Reveal>
          <Panel className="h-full">
            <PanelHeader title="Last 14 days" description="Hours on your projects each day. Hover or tab through a day." />
            <div className="px-5 pb-5">
              {totals.allSeconds === 0 ? (
                <EmptyState icon={<Clock3 className="h-6 w-6" />} title="No time yet" body="Days fill in as the team works on your projects." className="py-8" />
              ) : (
                <PortalBars data={data.last14} today={data.today} />
              )}
            </div>
          </Panel>
        </Reveal>
        <Reveal delay={0.08}>
          <Panel className="h-full">
            <PanelHeader title="Who's on your work" description="Hours this week, and who's tracking right now." />
            {data.people.length === 0 ? (
              <EmptyState icon={<Users className="h-6 w-6" />} title="Nobody yet" className="pb-8" />
            ) : (
              <ul className="px-2 pb-3">
                {data.people.slice(0, 7).map((p) => (
                  <li key={p.user_id}>
                    <Link href={timeline(data.today, p.user_id)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-sunken">
                      <span className="relative">
                        <Avatar name={p.name} size={32} userId={p.user_id} version={p.avatar_at} />
                        {p.running && <span className="live-dot absolute -bottom-0.5 -right-0.5 ring-2 ring-[var(--bg-raised)]" aria-label="Working now" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{p.name}</span>
                        <span className="block truncate text-xs text-muted">{p.running ? <span className="text-accent-text">Working now</span> : p.last_at ? `Last worked ${relative(p.last_at)}` : ""}</span>
                      </span>
                      <span className="tabular text-sm font-medium">{duration(p.week_seconds)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </Reveal>
      </div>

      <Reveal>
        <Panel>
          <PanelHeader
            title="Your projects"
            description={amounts ? "Hours, what's been billed, and how much of each budget is used." : "Hours tracked and how much of each budget is used."}
          />
          {data.projects.length === 0 ? (
            <EmptyState icon={<FolderKanban className="h-6 w-6" />} title="No projects yet" className="pb-10" />
          ) : (
            <ul className="grid gap-3 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-3">
              {data.projects.map((p, i) => {
                const budgetSeconds = p.budget_minutes ? p.budget_minutes * 60 : null;
                const used = budgetSeconds ? p.tracked_seconds / budgetSeconds : p.budget_cents ? p.amount_cents / p.budget_cents : null;
                const tone = used == null ? "teal" : used >= 1 ? "coral" : used >= 0.8 ? "amber" : "lime";
                const daysLeft = p.deadline ? Math.ceil((Date.parse(`${p.deadline}T00:00:00Z`) - Date.parse(`${data.today}T00:00:00Z`)) / 864e5) : null;
                const color = PROJECT_COLOR_VAR[p.color] ?? "var(--signal-500)";
                return (
                  <Reveal as="li" key={p.id} delay={0.05 * (i % 6)} className="relative overflow-hidden rounded-2xl border border-line bg-bg p-5 transition-shadow hover:shadow-2">
                    <span className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${color}, color-mix(in oklab, ${color} 30%, transparent))` }} aria-hidden />
                    <div className="flex items-start justify-between gap-3">
                      <p className="flex min-w-0 items-center gap-2 font-medium">
                        <ProjectDot color={p.color} />
                        <span className="truncate">{p.name}</span>
                      </p>
                      <span className="shrink-0 rounded-full bg-sunken px-2 py-0.5 text-[11px] text-muted">
                        {p.archived ? "Finished" : daysLeft === null ? (p.billing_type === "fixed" ? "Fixed price" : "Hourly") : daysLeft < 0 ? `${-daysLeft}d overdue` : daysLeft === 0 ? "Due today" : `${daysLeft}d left`}
                      </span>
                    </div>
                    <p className="mt-4 font-display text-2xl font-semibold tracking-[-0.03em]">
                      <CountUp value={p.tracked_seconds} kind="duration" />
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {duration(p.week_seconds)} this week
                      {amounts && (p.billing_type === "fixed" ? ` · ${money(p.amount_cents, currency)} fixed price` : ` · ${money(p.amount_cents, currency)} billed`)}
                    </p>
                    {used != null && (
                      <div className="mt-4 grid gap-1.5">
                        <GrowBar value={used} tone={tone} label={`${Math.round(used * 100)}% of budget used`} />
                        <p className="flex justify-between text-[11.5px] text-muted">
                          <span>{Math.round(used * 100)}% of budget</span>
                          <span>{budgetSeconds ? duration(budgetSeconds) : amounts && p.budget_cents ? money(p.budget_cents, currency) : ""}</span>
                        </p>
                      </div>
                    )}
                  </Reveal>
                );
              })}
            </ul>
          )}
        </Panel>
      </Reveal>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Reveal>
          <Panel className="h-full">
            <PanelHeader
              title="Latest work"
              description="Open any entry to see its 10-minute slots and leave a comment."
              action={<Link href={`/app/${ws}/timesheets`} className="text-xs text-muted hover:text-fg">Full timesheet</Link>}
            />
            {data.recent.length === 0 ? (
              <EmptyState icon={<Clock3 className="h-6 w-6" />} title="Nothing yet" className="pb-8" />
            ) : (
              <ol className="relative px-5 pb-5">
                <span className="absolute bottom-6 left-[29px] top-1 w-px bg-[linear-gradient(var(--signal-500),var(--tide-400),transparent)]" aria-hidden />
                {data.recent.map((e, i) => (
                  <Reveal as="li" key={e.id} delay={0.04 * i} className="relative">
                    <Link href={timeline(e.day, e.user_id)} className="group flex items-start gap-3 rounded-xl py-2.5 pl-0 pr-2 transition-colors hover:bg-sunken">
                      <span className="relative z-[1] mt-1 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-raised">
                        <ProjectDot color={e.project_color} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{e.description || <span className="text-subtle">No description</span>}</span>
                        <span className="block truncate text-xs text-muted">
                          {e.user_name} on {e.project_name}, {relative(e.started_at)}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-sm">
                        {e.ended_at ? <span className="tabular text-muted">{duration(e.seconds)}</span> : <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-fg">Live</span>}
                        <ArrowUpRight className="h-3.5 w-3.5 text-subtle opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                      </span>
                    </Link>
                  </Reveal>
                ))}
              </ol>
            )}
          </Panel>
        </Reveal>
        <Reveal delay={0.08}>
          <Panel className="h-full">
            <PanelHeader title="Your sign-offs" description="Weeks you've approved or sent back." />
            {data.decisions.length === 0 ? (
              <EmptyState icon={<MessageSquareText className="h-6 w-6" />} title="No decisions yet" body="Approve a week from the timesheet, or ask for changes with a note." className="pb-8" />
            ) : (
              <ul className="grid gap-2 px-5 pb-5">
                {data.decisions.map((d) => (
                  <li key={d.week_start}>
                    <Link href={`/app/${ws}/timesheets?week=${d.week_start}`} className="flex items-start gap-3 rounded-xl border border-line px-3.5 py-3 transition-colors hover:bg-sunken">
                      <span className={d.status === "approved" ? "mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--signal-500)]" : "mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--amber-500)]"} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">Week of {dayLabel(d.week_start, { month: "short", day: "numeric" })}</span>
                        <span className="block truncate text-xs text-muted">{d.status === "approved" ? "Approved" : `Changes asked: ${d.note ?? ""}`}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </Reveal>
      </div>
    </div>
  );
}
