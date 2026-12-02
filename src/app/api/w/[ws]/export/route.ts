import { routeWorkspace } from "@/server/route";
import { reportEntries, reportSummary } from "@/server/services/reports";
import { parseReportParams } from "@/server/report-filters";
import { entriesCsv, reportPdf } from "@/server/export";
import { audit } from "@/server/services/audit";
import { getSessionUser } from "@/server/auth/session";
import { can } from "@/lib/roles";
import { dayLabel } from "@/lib/format";

export const runtime = "nodejs";

const GROUP_LABEL = { project: "PROJECT", client: "CLIENT", member: "PERSON", day: "DAY", week: "WEEK OF", task: "TASK" } as const;

export async function GET(req: Request, { params }: RouteContext<"/api/w/[ws]/export">) {
  const { ws } = await params;
  const url = new URL(req.url);
  const format = url.searchParams.get("format") === "pdf" ? "pdf" : "csv";
  const user = await getSessionUser();
  const res = await routeWorkspace(ws, async (tx, ctx) => {
    const { group, filters } = parseReportParams(url.searchParams, ctx.workspace.timezone, ctx.workspace.week_start);
    const entries = await reportEntries(tx, ctx, filters);
    const showAmounts = can(ctx.role, "rates.view");
    await audit(tx, {
      workspaceId: ctx.workspace.id,
      actorId: ctx.userId,
      action: format === "pdf" ? "export.pdf" : "export.csv",
      metadata: { from: filters.from, to: filters.to, rows: entries.length },
    });
    const period = `${dayLabel(filters.from, { month: "short", day: "numeric", year: "numeric" })} to ${dayLabel(filters.to, { month: "short", day: "numeric", year: "numeric" })}`;
    const name = `hourpath-${ctx.workspace.slug}-${filters.from}-to-${filters.to}`;
    if (format === "csv") {
      return { body: entriesCsv(entries, { timezone: ctx.workspace.timezone, currency: ctx.workspace.currency, showAmounts }), type: "text/csv; charset=utf-8", name: `${name}.csv` };
    }
    const summary = await reportSummary(tx, ctx, filters, group);
    const pdf = await reportPdf({
      title: "Time report",
      workspace: ctx.workspace.name,
      period: `${period} (${ctx.workspace.timezone})`,
      generatedBy: user?.name ?? "HourPath",
      currency: ctx.workspace.currency,
      showAmounts,
      groupLabel: GROUP_LABEL[group],
      groups: summary.rows,
      totals: summary.totals,
      entries,
    });
    return { body: pdf, type: "application/pdf", name: `${name}.pdf` };
  });
  if (res instanceof Response) return res;
  return new Response(typeof res.body === "string" ? res.body : new Uint8Array(res.body), {
    headers: {
      "Content-Type": res.type,
      "Content-Disposition": `attachment; filename="${res.name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
