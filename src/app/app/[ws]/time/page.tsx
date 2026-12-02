import Link from "next/link";
import { ChevronLeft, ChevronRight, Timer } from "lucide-react";
import { pageQuery, requirePermission } from "@/server/pages/context";
import { getRunning, listEntries } from "@/server/services/time";
import { listMembers, listProjects, listTasks } from "@/server/services/workspace";
import { toEntryDTO, toProjectOptions, toRunningDTO, toTaskOptions } from "@/server/pages/dto";
import { can } from "@/lib/roles";
import { addDays, dayLabel, duration, todayIn, weekStartOf } from "@/lib/format";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { TimerBar } from "@/components/app/timer-bar";
import { EntriesList } from "@/components/app/entries-list";
import { AddEntryButton } from "@/components/app/add-entry-button";
import { CaptureControl } from "@/components/app/capture-control";
import { Kbd } from "@/components/ui/misc";
import { serverNow } from "@/server/clock";

export const metadata = { title: "Time" };

export default async function TimePage({ params, searchParams }: PageProps<"/app/[ws]/time">) {
  const { ws } = await params;
  const sp = await searchParams;
  const ctx = await requirePermission(ws, "time.track");
  const today = todayIn(ctx.workspace.timezone);
  const week = typeof sp.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? weekStartOf(sp.week, ctx.workspace.week_start) : weekStartOf(today, ctx.workspace.week_start);
  const weekEnd = addDays(week, 6);

  const data = await pageQuery(ws, async (tx, c, user) => {
    // Pad the window by a day each side; the client groups by its own local day.
    const from = new Date(`${addDays(week, -1)}T00:00:00Z`);
    const to = new Date(`${addDays(week, 8)}T00:00:00Z`);
    const [running, entries, projects, tasks, members] = await Promise.all([
      getRunning(tx, user.id),
      listEntries(tx, c, { from, to }),
      listProjects(tx, c),
      listTasks(tx, c),
      can(c.role, "time.edit_all") ? listMembers(tx, c) : Promise.resolve([]),
    ]);
    return { user, running, entries, projects, tasks, members };
  });

  const runningHere = data.running && data.running.workspace_id === ctx.workspace.id ? data.running : null;
  const elsewhere = data.running && !runningHere ? { workspaceSlug: data.running.workspace_slug } : null;
  const projects = toProjectOptions(data.projects);
  const tasks = toTaskOptions(data.tasks);
  const entries = data.entries.map(toEntryDTO);
  const inWeek = entries.filter((e) => {
    const d = e.startedAt.slice(0, 10);
    return d >= addDays(week, -1) && d <= addDays(weekEnd, 1);
  });
  const weekTotal = inWeek.reduce((s, e) => s + e.seconds, 0);
  const people = data.members.filter((m) => m.status === "active" && m.role !== "client_viewer").map((m) => ({ id: m.user_id, name: m.name }));
  const isThisWeek = week === weekStartOf(today, ctx.workspace.week_start);

  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Time"
        title="Track your work"
        description={
          <>
            Start a timer, or add time you forgot. Tip: <Kbd>Ctrl</Kbd> <Kbd>.</Kbd> starts and stops from anywhere on this page.
          </>
        }
        actions={<AddEntryButton slug={ws} projects={projects} tasks={tasks} people={people} />}
      />
      <TimerBar slug={ws} running={toRunningDTO(runningHere)} elsewhere={elsewhere} serverNow={serverNow()} projects={projects} tasks={tasks} />
      {ctx.workspace.screenshots_enabled && (
        <CaptureControl slug={ws} intervalMinutes={ctx.workspace.screenshot_interval_min} timerRunning={Boolean(runningHere && !runningHere.pause_started_at)} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Link href={`/app/${ws}/time?week=${addDays(week, -7)}`} className="grid h-9 w-9 place-items-center rounded-[10px] border border-line bg-raised hover:border-line-strong" aria-label="Previous week">
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <Link href={`/app/${ws}/time?week=${addDays(week, 7)}`} className="grid h-9 w-9 place-items-center rounded-[10px] border border-line bg-raised hover:border-line-strong" aria-label="Next week">
            <ChevronRight className="h-4 w-4" />
          </Link>
          <h2 className="ml-3 text-[15px] font-semibold">
            {isThisWeek ? "This week" : `${dayLabel(week, { month: "short", day: "numeric" })} – ${dayLabel(weekEnd, { month: "short", day: "numeric" })}`}
          </h2>
          {!isThisWeek && (
            <Link href={`/app/${ws}/time`} className="ml-2 text-xs text-muted underline-offset-4 hover:text-fg hover:underline">
              Back to today
            </Link>
          )}
        </div>
        <p className="text-sm text-muted">
          Week total <span className="ml-1 tabular font-semibold text-fg">{duration(weekTotal)}</span>
        </p>
      </div>

      {inWeek.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<Timer className="h-6 w-6" />}
            title={isThisWeek ? "Your week starts here" : "No time this week"}
            body={isThisWeek ? "Press Start above, or add time you've already worked." : "Nothing was tracked between these dates."}
          />
        </Panel>
      ) : (
        <EntriesList slug={ws} entries={inWeek} projects={projects} tasks={tasks} currentUserId={data.user.id} canEditOthers={can(ctx.role, "time.edit_all")} range={{ from: week, to: weekEnd }} />
      )}
    </div>
  );
}
