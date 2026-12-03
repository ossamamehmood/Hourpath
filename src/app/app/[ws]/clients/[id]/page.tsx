import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Link2 } from "lucide-react";
import { pageQuery } from "@/server/pages/context";
import { getClient, listProjects, listClients } from "@/server/services/workspace";
import { recentDecisions } from "@/server/services/client-portal";
import { NotFoundError } from "@/server/errors";
import { can } from "@/lib/roles";
import { dayLabel, duration, money, percent, relative } from "@/lib/format";
import { Badge, EmptyState, Panel, PanelHeader, ProjectDot, Progress, Stat, tile } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { ArchiveButton } from "@/components/app/archive-button";
import { archiveClientAction } from "@/app/app/actions";
import { EditClientButton } from "../client-buttons";

export default async function ClientPage({ params }: PageProps<"/app/[ws]/clients/[id]">) {
  const { ws, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await pageQuery(ws, async (tx, ctx) => {
    try {
      const client = await getClient(tx, ctx, id);
      const stats = (await listClients(tx, ctx, { includeArchived: true })).find((c) => c.id === id)!;
      const decisions = can(ctx.role, "time.view_all") || ctx.role === "client_viewer" ? await recentDecisions(tx, ctx, id, 8) : [];
      return { ctx, client, stats, decisions, projects: await listProjects(tx, ctx, { clientId: id, includeArchived: true }) };
    } catch (e) {
      if (e instanceof NotFoundError) return null;
      throw e;
    }
  });
  if (!data) notFound();
  const { ctx, client, stats, projects, decisions } = data;
  const manage = can(ctx.role, "clients.manage");
  const showRates = can(ctx.role, "rates.view");
  const value = projects.reduce((s, p) => s + p.billable_amount_cents, 0);
  return (
    <div className="grid gap-6">
      <div>
        {ctx.role !== "client_viewer" && (
          <Link href={`/app/${ws}/clients`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
            <ArrowLeft className="h-4 w-4" /> Clients
          </Link>
        )}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Client</p>
            <h1 className="mt-2 font-display text-[32px] font-semibold leading-tight">{client.name}</h1>
            <p className="mt-1 text-sm text-muted">
              {[client.contact_name, client.contact_email].filter(Boolean).join(" · ") || "No contact details"}
              {client.archived_at && <Badge tone="warning" className="ml-2">Archived</Badge>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {manage && <ArchiveButton archived={Boolean(client.archived_at)} action={archiveClientAction.bind(null, ws, client.id)} />}
            {can(ctx.role, "share.manage") && (
              <ButtonLink href={`/app/${ws}/reports?client=${client.id}&share=1`} variant="secondary" size="sm" icon={<Link2 className="h-3.5 w-3.5" />}>
                Share report
              </ButtonLink>
            )}
            {manage && <EditClientButton slug={ws} value={{ id: client.id, name: client.name, contactName: client.contact_name, contactEmail: client.contact_email, notes: client.notes }} />}
          </div>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Panel className="portal-tile hp-rise p-5" style={tile("lime", 0)}><Stat label="Tracked" value={duration(stats.tracked_seconds)} /></Panel>
        <Panel className="portal-tile hp-rise p-5" style={tile("teal", 1)}><Stat label="Billable" value={`${percent(stats.billable_seconds, stats.tracked_seconds)}%`} sub={duration(stats.billable_seconds)} /></Panel>
        <Panel className="portal-tile hp-rise p-5" style={tile("amber", 2)}>
          {showRates ? <Stat label="Billable value" value={money(value, ctx.workspace.currency)} /> : <Stat label="Projects" value={stats.project_count} />}
        </Panel>
      </div>
      {client.notes && manage && (
        <Panel className="p-5">
          <p className="eyebrow mb-2">Internal notes</p>
          <p className="whitespace-pre-wrap text-sm text-muted">{client.notes}</p>
        </Panel>
      )}
      {decisions.length > 0 && (
        <Panel>
          <PanelHeader title="Client sign-offs" description="Weeks this client approved or sent back from their portal." />
          <ul className="divide-y divide-[var(--line)] border-t border-line">
            {decisions.map((d) => (
              <li key={d.week_start} className="flex flex-wrap items-start gap-3 px-5 py-3.5 text-sm">
                <Badge tone={d.status === "approved" ? "accent" : "warning"}>{d.status === "approved" ? "Approved" : "Changes asked"}</Badge>
                <span className="min-w-0 flex-1">
                  <span className="font-medium">Week of {dayLabel(d.week_start, { month: "short", day: "numeric", year: "numeric" })}</span>
                  {d.note && <span className="mt-0.5 block whitespace-pre-wrap text-muted">{d.note}</span>}
                </span>
                <span className="text-xs text-subtle">
                  {d.decided_by_name ?? "Client"}, {relative(d.decided_at)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel>
        <PanelHeader title="Projects" action={<Link href={`/app/${ws}/reports?client=${client.id}`} className="text-xs text-muted hover:text-fg">Open report</Link>} />
        {projects.length === 0 ? (
          <EmptyState title="No projects for this client" body={can(ctx.role, "projects.manage") ? "Create a project and pick this client." : undefined} className="py-10" />
        ) : (
          <ul className="divide-y divide-[var(--line)] border-t border-line">
            {projects.map((p) => {
              const budget = p.budget_minutes ? p.budget_minutes * 60 : null;
              const used = budget ? p.tracked_seconds / budget : null;
              return (
                <li key={p.id}>
                  <Link href={`/app/${ws}/projects/${p.id}`} className="flex flex-wrap items-center gap-4 px-5 py-3.5 hover:bg-[color-mix(in_oklab,var(--signal-500)_8%,var(--bg-raised))]">
                    <span className="flex min-w-0 flex-1 items-center gap-2.5 font-medium">
                      <ProjectDot color={p.color} />
                      <span className="truncate">{p.name}</span>
                      {p.archived_at && <Badge tone="warning">Archived</Badge>}
                    </span>
                    {used != null && <Progress className="hidden w-32 sm:block" value={used} max={1} tone={used >= 1 ? "danger" : used >= 0.8 ? "warning" : "accent"} label="Budget used" />}
                    <span className="w-24 text-right text-sm tabular">{duration(p.tracked_seconds)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
