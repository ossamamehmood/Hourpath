import Link from "next/link";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { clientWeek } from "@/server/services/client-portal";
import { ClientTimesheet } from "./client-timesheet";
import { pageQuery } from "@/server/pages/context";
import { approvalsFor, timesheet } from "@/server/services/time";
import { listMembers, listProjects, listTasks } from "@/server/services/workspace";
import { toProjectOptions, toTaskOptions } from "@/server/pages/dto";
import { can } from "@/lib/roles";
import { addDays, dayLabel, duration, hours, monthBounds, todayIn, weekStartOf } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Avatar, Badge, EmptyState, PageHeader, Panel, ProjectDot } from "@/components/ui/misc";
import { AddEntryButton } from "@/components/app/add-entry-button";
import { ReviewButtons, SubmitWeekButton } from "./approval-buttons";

export const metadata = { title: "Timesheets" };

type View = "day" | "week" | "month";

const STATUS: Record<string, { label: string; tone: "accent" | "warning" | "danger" }> = {
  submitted: { label: "Waiting for review", tone: "warning" },
  approved: { label: "Approved", tone: "accent" },
  rejected: { label: "Sent back", tone: "danger" },
};

export default async function TimesheetsPage({ params, searchParams }: PageProps<"/app/[ws]/timesheets">) {
  const { ws } = await params;
  const sp = await searchParams;
  const data0 = await pageQuery(ws, async (_tx, ctx) => ctx);
  if (data0.role === "client_viewer") {
    // Clients get a read-only week of their projects, with sign-off.
    const tz0 = data0.workspace.timezone;
    const today0 = todayIn(tz0);
    const asked = [sp.week, sp.date].find((v): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v));
    const anchor0 = asked && asked <= today0 ? asked : today0;
    const view = await pageQuery(ws, async (tx, c) => ({
      week: await clientWeek(tx, c, { weekStart: weekStartOf(anchor0, c.workspace.week_start) }),
      client: await tx.one<{ name: string }>(`SELECT name FROM clients WHERE id = $1`, [c.clientId]),
    }));
    return (
      <ClientTimesheet
        ws={ws}
        week={view.week}
        today={today0}
        clientName={view.client?.name ?? "your"}
        currency={data0.workspace.currency}
        timezone={tz0}
      />
    );
  }
  const ctx = data0;
  const tz = ctx.workspace.timezone;
  const today = todayIn(tz);
  const view: View = sp.view === "day" || sp.view === "month" ? sp.view : "week";
  const team = sp.scope === "team" && can(ctx.role, "time.view_all");
  // Notifications link with ?week=, the page's own navigation with ?date=.
  const asked = [sp.date, sp.week].find((v): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v));
  const anchor = asked ?? today;

  let from = anchor;
  let to = anchor;
  if (view === "week") {
    from = weekStartOf(anchor, ctx.workspace.week_start);
    to = addDays(from, 6);
  } else if (view === "month") {
    const b = monthBounds(anchor);
    from = b.first;
    to = b.last;
  }
  const prev = view === "day" ? addDays(anchor, -1) : view === "week" ? addDays(from, -7) : addDays(from, -1);
  const next = view === "day" ? addDays(anchor, 1) : view === "week" ? addDays(from, 7) : addDays(to, 1);
  const weekStart = weekStartOf(anchor, ctx.workspace.week_start);

  const data = await pageQuery(ws, async (tx, c, user) => ({
    user,
    cells: await timesheet(tx, c, { from, to, userId: team ? "all" : undefined }),
    approvals: await approvalsFor(tx, c, weekStart),
    projects: await listProjects(tx, c, { includeArchived: true }),
    tasks: await listTasks(tx, c),
    members: team ? await listMembers(tx, c) : [],
  }));

  const projectMap = new Map(data.projects.map((p) => [p.id, p]));
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const total = data.cells.reduce((s, c) => s + c.seconds, 0);
  const billable = data.cells.reduce((s, c) => s + c.billable_seconds, 0);
  const mine = data.approvals.find((a) => a.user_id === data.user.id);
  const qs = (o: Record<string, string>) => {
    const p = new URLSearchParams({ view, date: anchor, ...(team ? { scope: "team" } : {}), ...o });
    return `/app/${ws}/timesheets?${p}`;
  };
  const title =
    view === "day"
      ? dayLabel(anchor, { weekday: "long", month: "long", day: "numeric" })
      : view === "week"
        ? `${dayLabel(from, { month: "short", day: "numeric" })} – ${dayLabel(to, { month: "short", day: "numeric", year: "numeric" })}`
        : dayLabel(from, { month: "long", year: "numeric" });

  // Rows: projects (mine) or people (team), with per-day totals.
  type Row = { key: string; label: string; color?: string | null; byDay: Map<string, number>; total: number; userId?: string };
  const rows = new Map<string, Row>();
  for (const c of data.cells) {
    const key = team ? c.user_id : (c.project_id ?? "none");
    const label = team
      ? (data.members.find((m) => m.user_id === c.user_id)?.name ?? "Unknown")
      : c.project_id
        ? (projectMap.get(c.project_id)?.name ?? "Project")
        : "No project";
    const r = rows.get(key) ?? { key, label, color: team ? undefined : c.project_id ? projectMap.get(c.project_id)?.color : null, byDay: new Map(), total: 0, userId: team ? c.user_id : undefined };
    r.byDay.set(c.day, (r.byDay.get(c.day) ?? 0) + c.seconds);
    r.total += c.seconds;
    rows.set(key, r);
  }
  if (team) {
    for (const m of data.members.filter((m) => m.status === "active" && m.role !== "client_viewer")) {
      if (!rows.has(m.user_id)) rows.set(m.user_id, { key: m.user_id, label: m.name, byDay: new Map(), total: 0, userId: m.user_id });
    }
  }
  const rowList = [...rows.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
  const dayTotals = new Map(days.map((d) => [d, data.cells.filter((c) => c.day === d).reduce((s, c) => s + c.seconds, 0)]));
  const exportHref = `/api/w/${ws}/export?format=csv&range=custom&from=${from}&to=${to}${team ? "" : `&member=${data.user.id}`}`;

  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Timesheets"
        title={team ? "Team timesheets" : "Your timesheet"}
        description={`Days follow the workspace time zone (${tz.replace(/_/g, " ")}).`}
        actions={
          <>
            <a href={exportHref} className="inline-flex h-8 items-center gap-2 rounded-md px-3 text-[13px] text-muted hover:bg-sunken hover:text-fg">
              <Download className="h-3.5 w-3.5" /> CSV
            </a>
            {!team && can(ctx.role, "time.track") && (
              <AddEntryButton slug={ws} projects={toProjectOptions(data.projects)} tasks={toTaskOptions(data.tasks)} defaultDate={view === "day" ? anchor : undefined} />
            )}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-[10px] border border-line bg-sunken p-0.5 text-sm" role="tablist" aria-label="View">
          {(["day", "week", "month"] as View[]).map((v) => (
            <Link key={v} href={qs({ view: v })} role="tab" aria-selected={view === v} className={cn("rounded-[8px] px-3 py-1.5 capitalize transition", view === v ? "bg-raised font-medium shadow-1" : "text-muted hover:text-fg")}>
              {v}
            </Link>
          ))}
        </div>
        {can(ctx.role, "time.view_all") && (
          <div className="inline-flex rounded-[10px] border border-line bg-sunken p-0.5 text-sm" role="tablist" aria-label="Scope">
            {[
              ["mine", "Mine"],
              ["team", "Team"],
            ].map(([s, l]) => (
              <Link
                key={s}
                href={`/app/${ws}/timesheets?${new URLSearchParams({ view, date: anchor, ...(s === "team" ? { scope: "team" } : {}) })}`}
                role="tab"
                aria-selected={(s === "team") === team}
                className={cn("rounded-[8px] px-3 py-1.5 transition", (s === "team") === team ? "bg-raised font-medium shadow-1" : "text-muted hover:text-fg")}
              >
                {l}
              </Link>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1">
          <Link href={qs({ date: prev })} className="grid h-9 w-9 place-items-center rounded-[10px] border border-line bg-raised hover:border-line-strong" aria-label="Previous">
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <Link href={qs({ date: next })} className="grid h-9 w-9 place-items-center rounded-[10px] border border-line bg-raised hover:border-line-strong" aria-label="Next">
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <Link href={qs({ date: today })} className="text-xs text-muted hover:text-fg">Today</Link>
        <p className="ml-auto text-sm text-muted">
          <span className="tabular font-semibold text-fg">{duration(total)}</span> total · <span className="tabular">{duration(billable)}</span> billable
        </p>
      </div>

      {!team && view === "week" && can(ctx.role, "time.track") && (
        <Panel className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex items-center gap-3 text-sm">
            {mine ? <Badge tone={STATUS[mine.status].tone}>{STATUS[mine.status].label}</Badge> : <Badge tone="outline">Not submitted</Badge>}
            <span className="text-muted">
              {mine?.status === "approved"
                ? `Approved${mine.reviewed_by_name ? ` by ${mine.reviewed_by_name}` : ""}. Entries are locked.`
                : mine?.status === "submitted"
                  ? "Locked while it's reviewed."
                  : mine?.status === "rejected"
                    ? `Sent back${mine.note ? `: “${mine.note}”` : ""}. Fix and resubmit.`
                    : ctx.workspace.require_timesheet_approval
                      ? "Your workspace asks for weekly submission."
                      : "Submit when the week is complete, if your team reviews timesheets."}
            </span>
          </div>
          {(!mine || mine.status === "rejected") && <SubmitWeekButton slug={ws} weekStart={from} disabled={total === 0} />}
        </Panel>
      )}

      {view === "month" ? (
        <Panel className="p-4">
          <div className="grid grid-cols-7 gap-1.5 text-xs">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="px-2 pb-1 text-subtle">{dayLabel(addDays(weekStartOf(from, ctx.workspace.week_start), i), { weekday: "short" })}</div>
            ))}
            {Array.from({ length: (new Date(`${from}T00:00:00Z`).getUTCDay() - ctx.workspace.week_start + 7) % 7 }).map((_, i) => (
              <div key={`pad${i}`} />
            ))}
            {days.map((d) => {
              const s = dayTotals.get(d) ?? 0;
              const intensity = Math.min(1, s / (8 * 3600));
              return (
                <Link
                  key={d}
                  href={qs({ view: "day", date: d })}
                  className={cn("flex aspect-[4/3] flex-col justify-between rounded-lg border p-2 transition hover:border-line-strong", d === today ? "border-fg" : "border-line")}
                  style={{ background: s ? `color-mix(in oklab, var(--chart-billable) ${Math.round(8 + intensity * 30)}%, var(--bg-raised))` : undefined }}
                  aria-label={`${dayLabel(d)}: ${duration(s)}`}
                >
                  <span className={cn("font-mono", d === today ? "font-semibold" : "text-muted")}>{Number(d.slice(8))}</span>
                  {s > 0 && <span className="tabular text-[13px] font-medium">{hours(s, 1)}h</span>}
                </Link>
              );
            })}
          </div>
        </Panel>
      ) : rowList.length === 0 ? (
        <Panel>
          <EmptyState title="No time in this period" body={team ? "Nobody tracked time here yet." : "Add time or start a timer to fill this in."} />
        </Panel>
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className="px-5 py-2.5 text-left text-[11.5px] font-medium uppercase tracking-[0.06em] text-subtle">{team ? "Person" : "Project"}</th>
                {days.map((d) => (
                  <th key={d} className={cn("px-2 py-2.5 text-center text-[11.5px] font-medium", d === today ? "text-fg" : "text-subtle")}>
                    {view === "day" ? "Hours" : (
                      <>
                        <span className="block uppercase tracking-[0.06em]">{dayLabel(d, { weekday: "short" })}</span>
                        <span className="font-mono">{Number(d.slice(8))}</span>
                      </>
                    )}
                  </th>
                ))}
                <th className="px-5 py-2.5 text-right text-[11.5px] font-medium uppercase tracking-[0.06em] text-subtle">Total</th>
                {team && view === "week" && <th className="px-5 py-2.5 text-right text-[11.5px] font-medium uppercase tracking-[0.06em] text-subtle">Status</th>}
              </tr>
            </thead>
            <tbody>
              {rowList.map((r) => {
                const a = team ? data.approvals.find((x) => x.user_id === r.userId) : undefined;
                return (
                  <tr key={r.key} className="border-b border-line">
                    <td className="px-5 py-3">
                      <span className="flex items-center gap-2.5 font-medium">
                        {team ? <Avatar name={r.label} size={24} /> : <ProjectDot color={r.color} />}
                        <span className="truncate">{r.label}</span>
                      </span>
                    </td>
                    {days.map((d) => {
                      const s = r.byDay.get(d) ?? 0;
                      return (
                        <td key={d} className={cn("px-2 py-3 text-center tabular", s ? "" : "text-line-strong", d === today && "bg-[color-mix(in_oklab,var(--accent)_7%,transparent)]")}>
                          {s ? hours(s) : "–"}
                        </td>
                      );
                    })}
                    <td className="px-5 py-3 text-right tabular font-semibold">{hours(r.total)}</td>
                    {team && view === "week" && (
                      <td className="px-5 py-2">
                        <div className="flex items-center justify-end gap-2">
                          {a ? <Badge tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Badge> : <span className="text-xs text-subtle">Not submitted</span>}
                          {a && r.userId && can(ctx.role, "timesheets.approve") && (r.userId !== data.user.id || ctx.role === "owner") && (
                            <ReviewButtons slug={ws} userId={r.userId} weekStart={from} status={a.status} name={r.label} />
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              <tr className="bg-[color-mix(in_oklab,var(--bg-raised)_94%,var(--fg))]">
                <td className="px-5 py-3 text-xs font-medium uppercase tracking-[0.06em] text-subtle">Day total</td>
                {days.map((d) => (
                  <td key={d} className="px-2 py-3 text-center tabular font-medium">{hours(dayTotals.get(d) ?? 0)}</td>
                ))}
                <td className="px-5 py-3 text-right tabular font-semibold">{hours(total)}</td>
                {team && view === "week" && <td />}
              </tr>
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
