import Link from "next/link";
import { Download, FileText } from "lucide-react";
import { pageQuery } from "@/server/pages/context";
import { reportSummary } from "@/server/services/reports";
import {
  listClients,
  listMembers,
  listProjects,
} from "@/server/services/workspace";
import { listShareLinks } from "@/server/services/share";
import { parseReportParams } from "@/server/report-filters";
import { can } from "@/lib/roles";
import {
  dayLabel,
  duration,
  hours,
  money,
  percent,
  PROJECT_COLOR_VAR,
} from "@/lib/format";
import { cn } from "@/lib/cn";
import { EmptyState, PageHeader, Panel, Stat } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button-styles";
import { BillableSplit } from "@/components/app/charts";
import { ShareLinks } from "./share-links";
import { serverNow } from "@/server/clock";

export const metadata = { title: "Reports" };

const GROUPS = [
  ["project", "Project"],
  ["client", "Client"],
  ["member", "Person"],
  ["task", "Task"],
  ["day", "Day"],
  ["week", "Week"],
] as const;

const PRESETS = [
  ["this_week", "This week"],
  ["last_week", "Last week"],
  ["this_month", "This month"],
  ["last_month", "Last month"],
  ["last_30", "Last 30 days"],
  ["this_year", "This year"],
  ["custom", "Custom"],
] as const;

export default async function ReportsPage({
  params,
  searchParams,
}: PageProps<"/app/[ws]/reports">) {
  const { ws } = await params;
  const sp = await searchParams;
  const data = await pageQuery(ws, async (tx, ctx) => {
    const parsed = parseReportParams(
      sp,
      ctx.workspace.timezone,
      ctx.workspace.week_start,
    );
    const viewAll = can(ctx.role, "reports.view_all");
    return {
      ctx,
      parsed,
      summary: await reportSummary(tx, ctx, parsed.filters, parsed.group),
      clients: ctx.role === "freelancer" ? [] : await listClients(tx, ctx),
      projects: await listProjects(tx, ctx, { includeArchived: true }),
      members: viewAll ? await listMembers(tx, ctx) : [],
      links: can(ctx.role, "share.manage") ? await listShareLinks(tx, ctx) : [],
    };
  });
  const { ctx, parsed, summary } = data;
  const f = parsed.filters;
  const showRates = can(ctx.role, "rates.view");
  const viewAll = can(ctx.role, "reports.view_all");
  const groups = GROUPS.filter(([g]) =>
    g === "member"
      ? viewAll
      : g === "client"
        ? ctx.role !== "freelancer"
        : true,
  );
  const max = Math.max(...summary.rows.map((r) => r.seconds), 1);
  const exportQs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp))
    if (typeof v === "string" && k !== "share") exportQs.set(k, v);
  exportQs.set("range", "custom");
  exportQs.set("from", f.from);
  exportQs.set("to", f.to);
  exportQs.set("group", parsed.group);
  const linkFor = (group: string) => {
    const q = new URLSearchParams(exportQs);
    q.set("group", group);
    q.set("range", parsed.preset);
    if (parsed.preset !== "custom") {
      q.delete("from");
      q.delete("to");
    }
    return `/app/${ws}/reports?${q}`;
  };
  const colorFor = (i: number, c: string | null) =>
    c ? PROJECT_COLOR_VAR[c] : `var(--chart-${(i % 6) + 1})`;

  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Reports"
        title="Where the time went"
        description={`${dayLabel(f.from, { month: "short", day: "numeric", year: "numeric" })} to ${dayLabel(f.to, { month: "short", day: "numeric", year: "numeric" })}${viewAll ? "" : ctx.role === "client_viewer" ? "" : " · your time only"}`}
        actions={
          <>
            <a
              href={`/api/w/${ws}/export?format=csv&${exportQs}`}
              className={buttonClass("secondary", "sm")}
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </a>
            <a
              href={`/api/w/${ws}/export?format=pdf&${exportQs}`}
              className={buttonClass("secondary", "sm")}
            >
              <FileText className="h-3.5 w-3.5" /> PDF
            </a>
          </>
        }
      />

      {/* Filters: a plain GET form so it works without JavaScript and every view is linkable. */}
      <form
        className="flex flex-wrap items-end gap-2 rounded-2xl border border-line bg-raised p-3 shadow-1"
        action={`/app/${ws}/reports`}
      >
        <input type="hidden" name="group" value={parsed.group} />
        <label className="grid gap-1 text-xs text-muted">
          Period
          <select
            name="range"
            defaultValue={parsed.preset}
            className="h-9 rounded-lg border border-line-strong bg-raised px-2 text-sm text-fg"
          >
            {PRESETS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-muted">
          From
          <input
            type="date"
            name="from"
            defaultValue={f.from}
            className="h-9 rounded-lg border border-line-strong bg-raised px-2 text-sm text-fg"
          />
        </label>
        <label className="grid gap-1 text-xs text-muted">
          To
          <input
            type="date"
            name="to"
            defaultValue={f.to}
            className="h-9 rounded-lg border border-line-strong bg-raised px-2 text-sm text-fg"
          />
        </label>
        {data.clients.length > 0 && ctx.role !== "client_viewer" && (
          <label className="grid gap-1 text-xs text-muted">
            Client
            <select
              name="client"
              defaultValue={f.clientIds?.[0] ?? ""}
              className="h-9 max-w-44 rounded-lg border border-line-strong bg-raised px-2 text-sm text-fg"
            >
              <option value="">All clients</option>
              {data.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid gap-1 text-xs text-muted">
          Project
          <select
            name="project"
            defaultValue={f.projectIds?.[0] ?? ""}
            className="h-9 max-w-44 rounded-lg border border-line-strong bg-raised px-2 text-sm text-fg"
          >
            <option value="">All projects</option>
            {data.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {viewAll && (
          <label className="grid gap-1 text-xs text-muted">
            Person
            <select
              name="member"
              defaultValue={f.userIds?.[0] ?? ""}
              className="h-9 max-w-40 rounded-lg border border-line-strong bg-raised px-2 text-sm text-fg"
            >
              <option value="">Everyone</option>
              {data.members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid gap-1 text-xs text-muted">
          Billable
          <select
            name="billable"
            defaultValue={f.billable}
            className="h-9 rounded-lg border border-line-strong bg-raised px-2 text-sm text-fg"
          >
            <option value="all">All entries</option>
            <option value="billable">Billable</option>
            <option value="nonbillable">Non-billable</option>
          </select>
        </label>
        <button className={buttonClass("primary", "sm", "h-9")}>Apply</button>
        <Link
          href={`/app/${ws}/reports`}
          className="h-9 px-2 text-xs leading-9 text-muted hover:text-fg"
        >
          Reset
        </Link>
      </form>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Panel className="p-5">
          <Stat
            label="Total"
            value={duration(summary.totals.seconds)}
            sub={`${summary.totals.entries} entries`}
          />
        </Panel>
        <Panel className="p-5">
          <Stat
            label="Billable"
            value={duration(summary.totals.billable_seconds)}
            sub={`${percent(summary.totals.billable_seconds, summary.totals.seconds)}% of total`}
          />
        </Panel>
        <Panel className="p-5">
          <Stat
            label="Non-billable"
            value={duration(
              summary.totals.seconds - summary.totals.billable_seconds,
            )}
          />
        </Panel>
        <Panel className="p-5">
          {showRates ? (
            <Stat
              label="Billable amount"
              value={money(summary.totals.amount_cents, ctx.workspace.currency)}
              sub="Billable hours × rates"
            />
          ) : (
            <Stat
              label="Average per entry"
              value={duration(
                summary.totals.entries
                  ? summary.totals.seconds / summary.totals.entries
                  : 0,
              )}
            />
          )}
        </Panel>
      </div>

      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
          <div
            className="inline-flex flex-wrap rounded-[10px] border border-line bg-sunken p-0.5 text-sm"
            role="tablist"
            aria-label="Group by"
          >
            {groups.map(([g, l]) => (
              <Link
                key={g}
                href={linkFor(g)}
                role="tab"
                aria-selected={parsed.group === g}
                className={cn(
                  "rounded-[8px] px-3 py-1.5 transition",
                  parsed.group === g
                    ? "bg-raised font-medium shadow-1"
                    : "text-muted hover:text-fg",
                )}
              >
                {l}
              </Link>
            ))}
          </div>
          {summary.totals.seconds > 0 && (
            <BillableSplit
              className="w-full max-w-xs"
              billable={summary.totals.billable_seconds}
              total={summary.totals.seconds}
            />
          )}
        </div>
        {summary.rows.length === 0 ? (
          <EmptyState
            title="No time matches these filters"
            body="Try a wider date range or clear a filter."
          />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-y border-line text-left text-[11.5px] uppercase tracking-[0.06em] text-subtle">
                  <th className="px-5 py-2.5 font-medium">
                    {GROUPS.find(([g]) => g === parsed.group)?.[1]}
                  </th>
                  <th className="hidden w-[38%] px-5 py-2.5 font-medium md:table-cell">
                    <span className="sr-only">Share of total</span>
                  </th>
                  <th className="px-5 py-2.5 text-right font-medium">Hours</th>
                  <th className="hidden px-5 py-2.5 text-right font-medium sm:table-cell">
                    Billable
                  </th>
                  {showRates && (
                    <th className="px-5 py-2.5 text-right font-medium">
                      Amount
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((r, i) => {
                  const label =
                    parsed.group === "day"
                      ? dayLabel(r.label, {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                        })
                      : parsed.group === "week"
                        ? `Week of ${dayLabel(r.label, { month: "short", day: "numeric" })}`
                        : r.label;
                  return (
                    <tr
                      key={r.key}
                      className="border-b border-line last:border-b-0"
                    >
                      <td className="px-5 py-3">
                        <span className="flex items-center gap-2.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ background: colorFor(i, r.color) }}
                            aria-hidden
                          />
                          <span className="truncate font-medium">{label}</span>
                        </span>
                      </td>
                      <td className="hidden px-5 py-3 md:table-cell">
                        <div className="flex items-center gap-3">
                          <div
                            className="h-2 flex-1 overflow-hidden rounded-full bg-sunken"
                            aria-hidden
                          >
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${(r.seconds / max) * 100}%`,
                                background: colorFor(i, r.color),
                              }}
                            />
                          </div>
                          <span className="w-10 text-right text-xs tabular text-muted">
                            {percent(r.seconds, summary.totals.seconds)}%
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3 text-right tabular">
                        {hours(r.seconds)}
                      </td>
                      <td className="hidden px-5 py-3 text-right tabular text-muted sm:table-cell">
                        {hours(r.billable_seconds)}
                      </td>
                      {showRates && (
                        <td className="px-5 py-3 text-right tabular">
                          {money(r.amount_cents, ctx.workspace.currency)}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-line-strong font-semibold">
                  <td className="px-5 py-3">Total</td>
                  <td className="hidden md:table-cell" />
                  <td className="px-5 py-3 text-right tabular">
                    {hours(summary.totals.seconds)}
                  </td>
                  <td className="hidden px-5 py-3 text-right tabular sm:table-cell">
                    {hours(summary.totals.billable_seconds)}
                  </td>
                  {showRates && (
                    <td className="px-5 py-3 text-right tabular">
                      {money(
                        summary.totals.amount_cents,
                        ctx.workspace.currency,
                      )}
                    </td>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Panel>

      {can(ctx.role, "share.manage") && (
        <Panel>
          <ShareLinks
            slug={ws}
            clients={data.clients
              .filter((c) => !c.archived_at)
              .map((c) => ({ id: c.id, name: c.name }))}
            projects={data.projects
              .filter((p) => !p.archived_at)
              .map((p) => ({ id: p.id, name: p.name, clientId: p.client_id }))}
            defaults={{ from: f.from, to: f.to, clientId: f.clientIds?.[0] }}
            tracking={{ screenshots: ctx.workspace.screenshots_enabled, activity: ctx.workspace.track_activity, apps: ctx.workspace.track_apps }}
            now={serverNow()}
            links={data.links.map((l) => ({
              id: l.id,
              title: l.title,
              tokenHint: l.token_hint,
              scope: l.project_name
                ? `${l.client_name ?? "Project"} › ${l.project_name}`
                : (l.client_name ?? "Client"),
              period: l.all_time
                ? "All time"
                : `${dayLabel(l.date_from, { month: "short", day: "numeric" })} – ${dayLabel(l.date_to, { month: "short", day: "numeric" })}`,
              hasPassword: l.has_password,
              canCopy: l.can_copy,
              extras: [l.show_screenshots && "screenshots", l.show_activity && "activity", l.show_apps && "apps"].filter((x): x is string => Boolean(x)),
              show: { members: l.show_members, descriptions: l.show_descriptions, amounts: l.show_amounts, screenshots: l.show_screenshots, activity: l.show_activity, apps: l.show_apps },
              expiresAt: l.expires_at
                ? new Date(l.expires_at).toISOString()
                : null,
              revokedAt: l.revoked_at
                ? new Date(l.revoked_at).toISOString()
                : null,
              views: l.views,
              opens: l.opens,
              lastViewedAt: l.last_viewed_at
                ? new Date(l.last_viewed_at).toISOString()
                : null,
              createdBy: l.created_by_name,
            }))}
          />
        </Panel>
      )}
    </div>
  );
}
