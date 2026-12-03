import Link from "next/link";
import { ChevronLeft, ChevronRight, Clock4, Download } from "lucide-react";
import { serverNow } from "@/server/clock";
import { pageQuery } from "@/server/pages/context";
import { dayBounds, listSlots } from "@/server/services/slots";
import { listMembers } from "@/server/services/workspace";
import { clientPeople, lastClientDay } from "@/server/services/client-portal";
import { listSlotComments } from "@/server/services/slot-comments";
import type { ThreadComment } from "@/components/app/slot-thread";
import { can } from "@/lib/roles";
import { addDays, dayLabel, duration, todayIn } from "@/lib/format";
import { EmptyState, PageHeader, Panel, PanelHeader, Stat } from "@/components/ui/misc";
import { MemberPicker, TimelineHours, type HourRow } from "./timeline-client";


/** Missing data reads quieter than real numbers. */
const NOT_RECORDED = <span className="text-[22px] font-medium tracking-normal text-subtle">Not recorded</span>;
const NOT_SHARED = <span className="text-[22px] font-medium tracking-normal text-subtle">Not shared</span>;

export const metadata = { title: "Timeline" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TimelinePage({ params, searchParams }: PageProps<"/app/[ws]/timeline">) {
  const { ws } = await params;
  const sp = await searchParams;
  const data = await pageQuery(ws, async (tx, ctx, user) => {
    const tz = ctx.workspace.timezone;
    const today = todayIn(tz);
    const isClient = ctx.role === "client_viewer";
    const viewAll = can(ctx.role, "time.view_all");
    const asked = typeof sp.member === "string" && UUID.test(sp.member) ? sp.member : null;
    // Clients pick among the people who worked on their projects.
    const people = isClient ? await clientPeople(tx, ctx) : [];
    const target = isClient ? (people.find((p) => p.user_id === asked)?.user_id ?? people[0]?.user_id ?? null) : viewAll && asked ? asked : user.id;
    // A client landing without a day sees the latest day with work for them.
    const lastDay = isClient && target && typeof sp.date !== "string" ? await lastClientDay(tx, ctx, target) : null;
    const date = typeof sp.date === "string" && DATE.test(sp.date) && sp.date <= today ? sp.date : (lastDay ?? today);
    const bounds = await dayBounds(tx, date, tz);
    const empty = { slots: [], trackedSeconds: 0, activityPct: null, apps: [], canDelete: false };
    const [day, members, comments] = await Promise.all([
      target ? listSlots(tx, ctx, { userId: target, ...bounds }) : Promise.resolve(empty),
      viewAll ? listMembers(tx, ctx) : Promise.resolve([]),
      target ? listSlotComments(tx, ctx, { userId: target, ...bounds }) : Promise.resolve([]),
    ]);
    const pickable = isClient
      ? people.map((p) => ({ id: p.user_id, name: p.name }))
      : members.filter((m) => m.status === "active" && m.role !== "client_viewer").map((m) => ({ id: m.user_id, name: m.user_id === user.id ? `${m.name} (you)` : m.name }));
    return { ctx, user, tz, today, date, viewAll, isClient, target, day, pickable, comments };
  });
  const { day, tz, date } = data;
  const now = serverNow();

  // Group slots into hours in the workspace's time zone: 6 positions per hour.
  const hourFmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" });
  const minuteFmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, minute: "numeric" });
  const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const hours = new Map<number, HourRow>();
  for (const s of day.slots) {
    const at = new Date(s.slotStart);
    const h = Number(hourFmt.format(at));
    const pos = Math.floor(Number(minuteFmt.format(at)) / 10);
    if (!hours.has(h)) {
      const label = h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`;
      hours.set(h, { hour: h, label, cells: [null, null, null, null, null, null] });
    }
    hours.get(h)!.cells[pos] = {
      ...s,
      range: `${timeFmt.format(at)} to ${timeFmt.format(new Date(at.getTime() + 600_000))}`,
      over: at.getTime() + 600_000 <= now,
    };
  }
  const rows = [...hours.values()].sort((a, b) => a.hour - b.hour);
  const shots = day.slots.reduce((n, s) => n + s.screenshots.length, 0);
  const targetName = data.target === data.user.id ? "You" : (data.pickable.find((m) => m.id === data.target)?.name ?? "Teammate");
  const q = (d: string) => `?date=${d}${data.target && data.target !== data.user.id ? `&member=${data.target}` : ""}`;
  const details = !data.isClient || data.ctx.workspace.client_portal_details;
  const byslot: Record<string, ThreadComment[]> = {};
  for (const c of data.comments) {
    (byslot[c.slot_start] ??= []).push({
      id: c.id,
      authorId: c.author_id,
      authorName: c.author_name,
      authorRole: c.author_role,
      kind: c.kind,
      body: c.body,
      createdAt: new Date(c.created_at).toISOString(),
      resolvedAt: c.resolved_at ? new Date(c.resolved_at).toISOString() : null,
      resolvedByName: c.resolved_by_name,
      resolution: c.resolution,
    });
  }
  const own = data.target === data.user.id;
  const perms = {
    me: data.user.id,
    canRequest: !own && (data.isClient || data.viewAll),
    canResolve: own || can(data.ctx.role, "time.edit_all"),
    canModerate: can(data.ctx.role, "time.edit_all"),
  };
  const focus = typeof sp.slot === "string" ? sp.slot : undefined;
  const commentCount = data.comments.length;
  const next = addDays(date, 1);
  // The workspace wants activity or apps, but nothing came in for your own tracked time: you're probably not using the desktop app.
  const wantsDesktop = (data.ctx.workspace.track_activity || data.ctx.workspace.track_apps) && own;
  const showAppHint = wantsDesktop && day.slots.length > 0 && day.activityPct === null && day.apps.length === 0;

  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Timeline"
        title={date === data.today ? "Today" : dayLabel(date, { weekday: "long", day: "numeric", month: "long" })}
        description={
          data.isClient
            ? `${targetName}'s work on your projects in 10-minute slots. Open any slot to comment, or to ask for time to be removed.`
            : `${targetName === "You" ? "Your" : `${targetName}'s`} day in 10-minute slots: tracked time, screenshots, activity and apps. Open a slot to comment.`
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(data.viewAll || data.isClient) && data.target && data.pickable.length > 0 && (
              <MemberPicker slug={ws} date={date} value={data.target} members={data.pickable} />
            )}
            <div className="flex items-center rounded-[10px] border border-line-strong bg-raised">
              <Link href={q(addDays(date, -1))} className="grid h-10 w-10 place-items-center rounded-l-[10px] hover:bg-sunken" aria-label="Previous day">
                <ChevronLeft className="h-4 w-4" />
              </Link>
              <form method="get" className="flex">
                {data.target && data.target !== data.user.id && <input type="hidden" name="member" value={data.target} />}
                <input
                  type="date"
                  name="date"
                  defaultValue={date}
                  max={data.today}
                  aria-label="Day"
                  className="h-10 border-x border-line bg-transparent px-2 text-sm outline-none"
                />
                <button type="submit" className="sr-only">Go</button>
              </form>
              {next <= data.today ? (
                <Link href={q(next)} className="grid h-10 w-10 place-items-center rounded-r-[10px] hover:bg-sunken" aria-label="Next day">
                  <ChevronRight className="h-4 w-4" />
                </Link>
              ) : (
                <span className="grid h-10 w-10 place-items-center text-subtle opacity-40" aria-hidden>
                  <ChevronRight className="h-4 w-4" />
                </span>
              )}
            </div>
          </div>
        }
      />

      {showAppHint && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-raised px-5 py-3.5 text-sm">
          <p className="text-muted">Your workspace records activity levels and apps. They come from the desktop app, which you haven&apos;t used this day.</p>
          <a href="/download" className="inline-flex h-9 items-center gap-2 rounded-full border border-line-strong px-4 text-[13px] font-medium hover:bg-sunken">
            <Download className="h-4 w-4" aria-hidden />
            Get the desktop app
          </a>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Tracked", value: duration(day.trackedSeconds), sub: `${day.slots.length} slots` },
          {
            label: "Activity",
            value: !details ? NOT_SHARED : day.activityPct === null ? NOT_RECORDED : `${day.activityPct}%`,
            sub: day.activityPct === null ? "Recorded by the desktop app" : "Average across tracked slots",
          },
          details
            ? { label: "Screenshots", value: String(shots), sub: shots ? "Click one to open it" : "None this day" }
            : { label: "Comments", value: String(commentCount), sub: "On this day's slots" },
          { label: "Top app", value: !details ? NOT_SHARED : (day.apps[0]?.name ?? NOT_RECORDED), sub: day.apps[0] ? `${day.apps[0].pct}% of app time` : "Recorded by the desktop app" },
        ].map((x) => (
          <div key={x.label} className="rounded-2xl border border-line bg-raised p-5 shadow-1">
            <Stat label={x.label} value={<span className="block truncate">{x.value}</span>} sub={x.sub} />
          </div>
        ))}
      </div>

      {day.apps.length > 0 && (
        <Panel>
          <PanelHeader title="Apps used" description="Share of the time the desktop app saw each app in front." />
          <ul className="grid gap-2.5 px-5 pb-5">
            {day.apps.slice(0, 8).map((a) => (
              <li key={a.name} className="grid grid-cols-[minmax(0,6.5rem)_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[minmax(0,10rem)_1fr_7.5rem]">
                <span className="truncate">{a.name}</span>
                <span className="h-2 overflow-hidden rounded-full bg-sunken" aria-hidden>
                  <span className="block h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${Math.max(2, a.pct)}%` }} />
                </span>
                <span className="whitespace-nowrap text-right font-mono text-xs tabular text-muted">
                  {a.pct}% · {duration(a.seconds)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel>
        <PanelHeader
          title="Slots"
          description={
            data.isClient
              ? "Each block is 10 minutes of work on your projects. Click one to see it and comment."
              : day.canDelete
                ? "Click a slot to see it and comment. Delete any finished slot to remove that time, its screenshot and its activity."
                : "Each block is 10 minutes. Click one to see it and comment."
          }
        />
        {rows.length === 0 || !data.target ? (
          <EmptyState
            icon={<Clock4 className="h-6 w-6" />}
            title={data.isClient ? "No work on your projects this day" : "Nothing tracked this day"}
            body={data.isClient ? "Use the arrows to move between days, or pick someone else." : "Start the timer on the Time page or in the desktop app, and your slots appear here."}
            className="pb-10"
          />
        ) : (
          <TimelineHours slug={ws} userId={data.target} canDelete={day.canDelete} rows={rows} comments={byslot} perms={perms} focus={focus} showDetails={details} />
        )}
      </Panel>
    </div>
  );
}
