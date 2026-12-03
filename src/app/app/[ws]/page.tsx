import Link from "next/link";
import { CalendarCheck2, Clock3, FolderKanban, Hourglass, Sparkles, Users } from "lucide-react";
import { pageQuery } from "@/server/pages/context";
import { dashboard } from "@/server/services/reports";
import { listProjects, listTasks, setupProgress } from "@/server/services/workspace";
import { listDevices } from "@/server/services/devices";
import { cookies } from "next/headers";
import { SetupChecklist } from "@/components/app/setup-checklist";
import { getRunning, listEntries } from "@/server/services/time";
import { toEntryDTO, toProjectOptions, toRunningDTO, toTaskOptions } from "@/server/pages/dto";
import { can } from "@/lib/roles";
import { PROJECT_COLOR_VAR, addDays, dayLabel, duration, money, percent, relative, todayIn } from "@/lib/format";
import { Avatar, Badge, EmptyState, Panel, PanelHeader, Progress, ProjectDot, StatTile } from "@/components/ui/misc";
import { CountUp } from "@/components/portal/portal-ui";
import { ButtonLink } from "@/components/ui/button";
import { DailyBars, BillableSplit } from "@/components/app/charts";
import { TimerBar } from "@/components/app/timer-bar";
import { daysFromNow, serverNow } from "@/server/clock";
import { portalOverview } from "@/server/services/client-portal";
import { ClientPortal } from "./client-portal";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage({ params, searchParams }: PageProps<"/app/[ws]">) {
  const { ws } = await params;
  const { welcome } = await searchParams;
  // Client viewers get their own portal instead of the team dashboard.
  const portal = await pageQuery(ws, async (tx, ctx, user) =>
    ctx.role === "client_viewer" ? { ctx, user, data: await portalOverview(tx, ctx) } : null,
  );
  if (portal) {
    return (
      <ClientPortal
        ws={ws}
        workspaceName={portal.ctx.workspace.name}
        currency={portal.ctx.workspace.currency}
        firstName={portal.user.name.split(" ")[0]}
        data={portal.data}
      />
    );
  }
  const data = await pageQuery(ws, async (tx, ctx, user) => {
    const d = await dashboard(tx, ctx);
    const tracks = can(ctx.role, "time.track");
    return {
      ctx,
      user,
      d,
      tracks,
      running: tracks ? await getRunning(tx, user.id) : null,
      projects: tracks ? toProjectOptions(await listProjects(tx, ctx)) : [],
      tasks: tracks ? toTaskOptions(await listTasks(tx, ctx)) : [],
      recent: tracks ? (await listEntries(tx, ctx, { from: daysFromNow(-14), to: daysFromNow(1), limit: 6 })).map(toEntryDTO) : [],
      projectCount: (await listProjects(tx, ctx)).length,
      setup: can(ctx.role, "projects.manage") ? await setupProgress(tx, ctx) : null,
    };
  });
  // "Get set up": for people who run the workspace, until it's done or hidden.
  const setupHidden = (await cookies()).get(`hp_setup_hidden_${ws}`)?.value === "1";
  const setup = data.setup;
  const setupDone = setup ? setup.clients && setup.projects && setup.tracked && setup.team : true;
  const showSetup = Boolean(setup) && !setupDone && !setupHidden;
  const hasDesktop = showSetup ? (await listDevices(data.user.id)).length > 0 : false;
  const { ctx, d, user } = data;
  const tz = ctx.workspace.timezone;
  const today = todayIn(tz);
  const firstName = user.name.split(" ")[0];
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: user.timezone, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const scope = d.teamView ? "Team" : "Your";
  const runningHere = data.running && data.running.workspace_id === ctx.workspace.id ? data.running : null;
  const elsewhere = data.running && !runningHere ? { workspaceSlug: data.running.workspace_slug } : null;
  const showRates = can(ctx.role, "rates.view");

  return (
    <div className="grid gap-6">
      <section className="portal-hero hp-rise rounded-[1.5rem] px-6 py-7 shadow-3 sm:px-9 sm:py-8" aria-label="This week">
        <div className="portal-sheen" aria-hidden />
        <div className="grid gap-7 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-end">
          <div>
            <p className="flex items-center gap-2 text-[13px] text-[#d7f59a]">
              <Sparkles className="h-4 w-4" aria-hidden />
              {dayLabel(today, { weekday: "long", month: "long", day: "numeric" })}
            </p>
            <h1 className="mt-3 font-display text-[clamp(2rem,4.4vw,3.1rem)] font-semibold leading-[1.02] tracking-[-0.04em] text-white">
              {welcome ? `${ctx.workspace.name} is ready.` : `${greeting}, ${firstName}.`}
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/75">
              {welcome
                ? "Add a client and a project, then start the timer. You can invite your team any time."
                : d.teamView
                  ? "Where the team's hours are going this week."
                  : "Where your hours are going this week."}
            </p>
            {d.teamView && d.running.length > 0 && (
              <div className="mt-5 flex items-center gap-3">
                <span className="flex -space-x-2">
                  {d.running.slice(0, 5).map((r) => (
                    <span key={r.user_id} className="rounded-full ring-2 ring-[#134a2f]">
                      <Avatar name={r.user_name} size={30} userId={r.user_id} version={d.team.find((m) => m.user_id === r.user_id)?.avatar_updated_at} />
                    </span>
                  ))}
                </span>
                <span className="flex items-center gap-2 text-[13px] text-white/80">
                  <span className="live-dot" aria-hidden />
                  {d.running.length} tracking right now
                </span>
              </div>
            )}
            <div className="mt-6 flex flex-wrap gap-2">
              {data.tracks && (
                <ButtonLink href={`/app/${ws}/time`} variant="accent" size="md">
                  Open timer
                </ButtonLink>
              )}
              <ButtonLink href={`/app/${ws}/reports`} variant="secondary" size="md" className="border-white/25 bg-white/10 text-white shadow-none hover:border-white/50">
                Reports
              </ButtonLink>
            </div>
          </div>
          <div className="rounded-2xl border border-white/15 bg-white/[0.07] p-5 backdrop-blur-sm">
            <p className="text-[13px] text-white/70">{scope} this week</p>
            <p className="mt-1 font-display text-[clamp(2.4rem,5vw,3.5rem)] font-semibold leading-none tracking-[-0.045em] text-[#e0fd8c]">
              <CountUp value={d.totals.week} kind="duration" />
            </p>
            <div className="mt-4 grid gap-1.5">
              <div className="h-2 overflow-hidden rounded-full bg-white/10" aria-hidden>
                <div className="hp-grow h-full rounded-full bg-[linear-gradient(90deg,var(--signal-500),var(--signal-300))]" style={{ width: `${percent(d.totals.week_billable, d.totals.week)}%` }} />
              </div>
              <p className="flex justify-between text-xs text-white/70">
                <span>{percent(d.totals.week_billable, d.totals.week)}% billable</span>
                <span>{duration(d.totals.today)} today</span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {data.tracks && <TimerBar slug={ws} running={toRunningDTO(runningHere)} elsewhere={elsewhere} serverNow={serverNow()} projects={data.projects} tasks={data.tasks} />}

      {showSetup && setup && (
        <SetupChecklist
          slug={ws}
          steps={[
            { key: "client", title: "Add a client", body: "Who the work is for. Reports and client links are built around clients.", href: `/app/${ws}/clients?new=1`, action: "Add a client", done: setup.clients },
            { key: "project", title: "Create a project", body: "Give it an hourly rate or a fixed price, and a budget if you like.", href: `/app/${ws}/projects?new=1`, action: "Create a project", done: setup.projects },
            { key: "track", title: "Track your first hour", body: "Press Start above, or add time you've already worked.", href: `/app/${ws}/time`, action: "Open the timer", done: setup.tracked },
            { key: "team", title: "Invite your team", body: "Roles decide who sees what. Clients can get read-only access too.", href: `/app/${ws}/team`, action: "Invite people", done: setup.team },
            { key: "desktop", title: "Get the desktop app", body: "Timer in the tray or menu bar, plus screenshots and activity if your workspace uses them.", href: "/download", action: "Download", done: hasDesktop, optional: true },
          ]}
        />
      )}

      <section aria-label="Totals" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile index={1} tint="lime" icon={<Clock3 className="h-[18px] w-[18px]" />} label={`${scope} today`} value={<CountUp value={d.totals.today} kind="duration" />} sub={d.running.length ? `${d.running.length} timer${d.running.length === 1 ? "" : "s"} running` : "No timer running"} />
        <StatTile index={2} tint="teal" icon={<CalendarCheck2 className="h-[18px] w-[18px]" />} label={`${scope} this month`} value={<CountUp value={d.totals.month} kind="duration" />} sub={`${duration(d.totals.month_billable)} billable`} />
        <StatTile index={3} tint="amber" icon={<Hourglass className="h-[18px] w-[18px]" />} label="All time" value={<CountUp value={d.totals.all_time} kind="duration" />} sub="Tracked in this workspace" />
        {d.teamView ? (
          <StatTile index={4} tint="sky" icon={<Users className="h-[18px] w-[18px]" />} label="Active people" value={`${d.activeMembers.n}/${d.activeMembers.total}`} sub="Tracked time in the last 7 days" />
        ) : (
          <StatTile index={4} tint="sky" icon={<FolderKanban className="h-[18px] w-[18px]" />} label="Projects" value={<CountUp value={data.projectCount} kind="int" />} sub="You can track on" />
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHeader title="Last 14 days" description={`${scope} hours per day, billable vs non-billable.`} />
          <div className="px-5 pb-5">
            {d.totals.all_time === 0 ? (
              <EmptyState icon={<Clock3 className="h-6 w-6" />} title="No time yet" body="Start the timer or add an entry. Your days will fill in here." className="py-10" />
            ) : (
              <>
                <DailyBars data={d.lastDays} today={today} />
                <BillableSplit
                  className="mt-5 border-t border-line pt-4"
                  billable={d.lastDays.reduce((s, x) => s + x.billable_seconds, 0)}
                  total={d.lastDays.reduce((s, x) => s + x.seconds, 0)}
                />
              </>
            )}
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title={d.teamView ? "Right now" : "Recent entries"}
            description={d.teamView ? "Who's tracking, and on what." : "Your latest work."}
            action={<Link href={`/app/${ws}/${d.teamView ? "team" : "time"}`} className="text-xs text-muted hover:text-fg">View all</Link>}
          />
          <ul className="px-2 pb-3">
            {d.teamView ? (
              d.team.length === 0 ? (
                <li><EmptyState icon={<Users className="h-6 w-6" />} title="Just you so far" body="Invite teammates to see their activity here." className="py-8" /></li>
              ) : (
                d.team.slice(0, 7).map((m, i) => {
                  const live = d.running.find((r) => r.user_id === m.user_id);
                  return (
                    <li key={m.user_id} className="hp-rise flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-sunken" style={{ ["--i" as string]: i + 4 }}>
                      <Avatar name={m.name} size={30} userId={m.user_id} version={m.avatar_updated_at} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{m.name}</p>
                        <p className="truncate text-xs text-muted">
                          {live ? (
                            <>
                              <span className={live.paused ? "text-warning" : "text-accent-text"}>{live.paused ? "Paused" : "Tracking"}</span>
                              {live.project_name ? ` · ${live.project_name}` : ""}
                              {live.description ? ` · ${live.description}` : ""}
                            </>
                          ) : m.last_entry_at ? (
                            `Last tracked ${relative(m.last_entry_at)}`
                          ) : (
                            "No time this week"
                          )}
                        </p>
                      </div>
                      {live && !live.paused && <span className="live-dot" aria-label="Tracking now" />}
                      <span className="tabular text-sm text-muted">{duration(m.week_seconds)}</span>
                    </li>
                  );
                })
              )
            ) : data.recent.length === 0 ? (
              <li><EmptyState icon={<Clock3 className="h-6 w-6" />} title="Nothing tracked yet" className="py-8" /></li>
            ) : (
              data.recent.map((e, i) => (
                <li key={e.id} className="hp-rise flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-sunken" style={{ ["--i" as string]: i + 4 }}>
                  <ProjectDot color={e.projectColor} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{e.description || <span className="text-subtle">No description</span>}</p>
                    <p className="truncate text-xs text-muted">{e.projectName ?? "No project"} · {relative(e.startedAt)}</p>
                  </div>
                  <span className="tabular text-sm text-muted">{e.endedAt ? duration(e.seconds) : <Badge tone="accent">Running</Badge>}</span>
                </li>
              ))
            )}
          </ul>
        </Panel>
      </div>

      <Panel>
        <PanelHeader
          title="Projects"
          description="Progress against budget, so overruns show up before the invoice does."
          action={<Link href={`/app/${ws}/projects`} className="text-xs text-muted hover:text-fg">All projects</Link>}
        />
        {d.projects.length === 0 ? (
          <EmptyState
            icon={<FolderKanban className="h-6 w-6" />}
            title="No projects yet"
            body="Projects group time by client and keep budgets honest."
            action={can(ctx.role, "projects.manage") ? <ButtonLink href={`/app/${ws}/projects?new=1`} size="sm">Create a project</ButtonLink> : undefined}
            className="py-10"
          />
        ) : (
          <ul className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
            {d.projects.map((p) => {
              const budgetSeconds = p.budget_minutes ? p.budget_minutes * 60 : null;
              const used = budgetSeconds ? p.tracked_seconds / budgetSeconds : p.budget_cents ? p.amount_cents / p.budget_cents : null;
              const tone = used == null ? "secondary" : used >= 1 ? "danger" : used >= 0.8 ? "warning" : "accent";
              const daysLeft = p.deadline ? Math.ceil((Date.parse(`${p.deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5) : null;
              return (
                <li key={p.id} className="hp-lift relative overflow-hidden rounded-2xl border border-line bg-bg">
                  <span className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${PROJECT_COLOR_VAR[p.color] ?? "var(--signal-500)"}, transparent)` }} aria-hidden />
                  <Link href={`/app/${ws}/projects/${p.id}`} className="block p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 truncate font-medium"><ProjectDot color={p.color} />{p.name}</p>
                        <p className="mt-0.5 truncate text-xs text-muted">{p.client_name ?? "Internal"}</p>
                      </div>
                      {daysLeft !== null && (
                        <Badge tone={daysLeft < 0 ? "danger" : daysLeft <= 7 ? "warning" : "outline"}>
                          {daysLeft < 0 ? `${-daysLeft}d overdue` : daysLeft === 0 ? "Due today" : `${daysLeft}d left`}
                        </Badge>
                      )}
                    </div>
                    <div className="mt-4 flex items-baseline justify-between text-sm">
                      <span className="tabular font-medium">{duration(p.tracked_seconds)}</span>
                      <span className="text-xs text-muted">
                        {budgetSeconds
                          ? `of ${duration(budgetSeconds)} budget`
                          : p.budget_cents && showRates
                            ? `${money(p.amount_cents, ctx.workspace.currency)} of ${money(p.budget_cents, ctx.workspace.currency)}`
                            : `${duration(p.week_seconds)} in the last 7 days`}
                      </span>
                    </div>
                    {used != null && <Progress className="mt-2" value={used} max={1} tone={tone} label={`${Math.round(used * 100)}% of budget used`} />}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <p className="sr-only">Data as of {addDays(today, 0)}.</p>
    </div>
  );
}
