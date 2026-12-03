import Link from "next/link";
import { Clock3, FolderKanban, Users } from "lucide-react";
import { pageQuery } from "@/server/pages/context";
import { dashboard } from "@/server/services/reports";
import { listProjects, listTasks, setupProgress } from "@/server/services/workspace";
import { listDevices } from "@/server/services/devices";
import { cookies } from "next/headers";
import { SetupChecklist } from "@/components/app/setup-checklist";
import { getRunning, listEntries } from "@/server/services/time";
import { toEntryDTO, toProjectOptions, toRunningDTO, toTaskOptions } from "@/server/pages/dto";
import { can } from "@/lib/roles";
import { addDays, dayLabel, duration, money, percent, relative, todayIn } from "@/lib/format";
import { Avatar, Badge, EmptyState, PageHeader, Panel, PanelHeader, Progress, ProjectDot, Stat } from "@/components/ui/misc";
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
      <PageHeader
        eyebrow={dayLabel(today, { weekday: "long", month: "long", day: "numeric" })}
        title={welcome ? `${ctx.workspace.name} is ready.` : `${greeting}, ${firstName}.`}
        description={
          welcome
            ? "Add a client and a project, then start the timer. You can invite your team any time."
            : d.teamView
              ? "Where the team's hours are going this week."
              : "Where your hours are going this week."
        }
        actions={
          <>
            <ButtonLink href={`/app/${ws}/reports`} variant="secondary" size="sm">Reports</ButtonLink>
            {data.tracks && <ButtonLink href={`/app/${ws}/time`} size="sm">Open timer</ButtonLink>}
          </>
        }
      />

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
        <Panel className="p-5">
          <Stat label={`${scope} today`} value={duration(d.totals.today)} />
        </Panel>
        <Panel className="p-5">
          <Stat label={`${scope} this week`} value={duration(d.totals.week)} sub={`${percent(d.totals.week_billable, d.totals.week)}% billable`} />
        </Panel>
        <Panel className="p-5">
          <Stat label={`${scope} this month`} value={duration(d.totals.month)} sub={`${duration(d.totals.month_billable)} billable`} />
        </Panel>
        <Panel className="p-5">
          {d.teamView ? (
            <Stat
              label="Active people"
              value={`${d.activeMembers.n}/${d.activeMembers.total}`}
              sub={d.running.length ? `${d.running.length} tracking right now` : "Nobody tracking right now"}
            />
          ) : (
            <Stat label="All time" value={duration(d.totals.all_time)} sub="Tracked in this workspace" />
          )}
        </Panel>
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
                d.team.slice(0, 7).map((m) => {
                  const live = d.running.find((r) => r.user_id === m.user_id);
                  return (
                    <li key={m.user_id} className="flex items-center gap-3 rounded-xl px-3 py-2.5">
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
              data.recent.map((e) => (
                <li key={e.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5">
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
          <ul className="grid gap-px overflow-hidden rounded-b-2xl border-t border-line bg-[var(--line)] sm:grid-cols-2">
            {d.projects.map((p) => {
              const budgetSeconds = p.budget_minutes ? p.budget_minutes * 60 : null;
              const used = budgetSeconds ? p.tracked_seconds / budgetSeconds : p.budget_cents ? p.amount_cents / p.budget_cents : null;
              const tone = used == null ? "secondary" : used >= 1 ? "danger" : used >= 0.8 ? "warning" : "accent";
              const daysLeft = p.deadline ? Math.ceil((Date.parse(`${p.deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5) : null;
              return (
                <li key={p.id} className="bg-raised">
                  <Link href={`/app/${ws}/projects/${p.id}`} className="block p-5 transition-colors hover:bg-[color-mix(in_oklab,var(--bg-raised)_92%,var(--fg))]">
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
