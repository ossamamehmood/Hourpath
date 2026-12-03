import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock } from "lucide-react";
import { pageQuery } from "@/server/pages/context";
import { getProject, listClients, listMembers, listTasks, listProjects } from "@/server/services/workspace";
import { listEntries } from "@/server/services/time";
import { toEntryDTO, toProjectOptions, toTaskOptions } from "@/server/pages/dto";
import { NotFoundError } from "@/server/errors";
import { can } from "@/lib/roles";
import { duration, money, percent, todayIn } from "@/lib/format";
import { Avatar, Badge, EmptyState, Panel, PanelHeader, Progress, ProjectDot, Stat, tile } from "@/components/ui/misc";
import { EntriesList } from "@/components/app/entries-list";
import { TasksPanel } from "@/components/app/tasks-panel";
import { ArchiveButton } from "@/components/app/archive-button";
import { archiveProjectAction } from "@/app/app/actions";
import { EditProjectButton } from "../new-project";
import { BillableSplit } from "@/components/app/charts";
import { daysFromNow } from "@/server/clock";

export default async function ProjectPage({ params }: PageProps<"/app/[ws]/projects/[id]">) {
  const { ws, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await pageQuery(ws, async (tx, ctx, user) => {
    try {
      const project = await getProject(tx, ctx, id);
      const viewAll = can(ctx.role, "time.view_all");
      return {
        ctx,
        user,
        project,
        tasks: await listTasks(tx, ctx, id),
        allTasks: toTaskOptions(await listTasks(tx, ctx)),
        projects: toProjectOptions(await listProjects(tx, ctx)),
        clients: can(ctx.role, "projects.manage") ? await listClients(tx, ctx) : [],
        members: can(ctx.role, "projects.manage") || can(ctx.role, "tasks.manage") ? await listMembers(tx, ctx) : [],
        entries: (
          await listEntries(tx, ctx, { from: daysFromNow(-60), to: daysFromNow(1), projectId: id, userId: viewAll ? "all" : undefined, limit: 30 })
        ).map(toEntryDTO),
      };
    } catch (e) {
      if (e instanceof NotFoundError) return null;
      throw e;
    }
  });
  if (!data) notFound();
  const { ctx, project: p } = data;
  const showRates = can(ctx.role, "rates.view");
  const manage = can(ctx.role, "projects.manage");
  const budget = p.budget_minutes ? p.budget_minutes * 60 : null;
  const used = budget ? p.tracked_seconds / budget : p.budget_cents ? p.billable_amount_cents / p.budget_cents : null;
  const today = todayIn(ctx.workspace.timezone);
  const daysLeft = p.deadline ? Math.ceil((Date.parse(`${p.deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5) : null;
  const people = data.members.filter((m) => m.status === "active" && m.role !== "client_viewer").map((m) => ({ id: m.user_id, name: m.name }));

  return (
    <div className="grid gap-6">
      <div>
        <Link href={`/app/${ws}/projects`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
          <ArrowLeft className="h-4 w-4" /> Projects
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-2">
              <ProjectDot color={p.color} /> {p.client_name ?? "Internal project"}
            </p>
            <h1 className="mt-2 font-display text-[32px] font-semibold leading-tight">{p.name}</h1>
            {p.description && <p className="mt-1 max-w-2xl text-sm text-muted">{p.description}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {p.archived_at && <Badge tone="warning">Archived</Badge>}
              <Badge tone={p.billable ? "accent" : "outline"}>{p.billable ? "Billable" : "Non-billable"}</Badge>
              {showRates && p.rate_cents != null && <Badge tone="outline">{money(p.rate_cents, ctx.workspace.currency)}/h</Badge>}
              {p.visibility === "members" && <Badge>Assigned people only</Badge>}
            </div>
          </div>
          {manage && (
            <div className="flex gap-2">
              <ArchiveButton archived={Boolean(p.archived_at)} action={archiveProjectAction.bind(null, ws, p.id)} />
              <EditProjectButton
                slug={ws}
                clients={data.clients.map((c) => ({ id: c.id, name: c.name }))}
                people={people}
                currency={ctx.workspace.currency}
                showRates={showRates}
                value={{
                  id: p.id,
                  name: p.name,
                  description: p.description,
                  clientId: p.client_id,
                  color: p.color,
                  billable: p.billable,
                  rateCents: p.rate_cents,
                  billingType: p.billing_type,
                  fixedPriceCents: p.fixed_price_cents,
                  budgetMinutes: p.budget_minutes,
                  budgetCents: p.budget_cents,
                  deadline: p.deadline,
                  visibility: p.visibility,
                  memberIds: p.members.map((m) => m.user_id),
                }}
              />
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Panel className="portal-tile hp-rise p-5" style={tile("lime", 0)}>
          <Stat label="Tracked" value={duration(p.tracked_seconds)} sub={`${percent(p.billable_seconds, p.tracked_seconds)}% billable`} />
        </Panel>
        <Panel className="portal-tile hp-rise p-5" style={tile("teal", 1)}>
          <Stat
            label="Budget"
            value={used == null ? "None" : `${Math.round(used * 100)}%`}
            sub={budget ? `${duration(p.tracked_seconds)} of ${duration(budget)}` : p.budget_cents && showRates ? `${money(p.billable_amount_cents, ctx.workspace.currency)} of ${money(p.budget_cents, ctx.workspace.currency)}` : "No budget set"}
          />
          {used != null && <Progress className="mt-3" value={used} max={1} tone={used >= 1 ? "danger" : used >= 0.8 ? "warning" : "accent"} label="Budget used" />}
        </Panel>
        <Panel className="portal-tile hp-rise p-5" style={tile("amber", 2)}>
          <Stat
            label="Deadline"
            value={p.deadline ? new Date(`${p.deadline}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "None"}
            sub={daysLeft == null ? "No due date" : daysLeft < 0 ? `${-daysLeft} days overdue` : daysLeft === 0 ? "Due today" : `${daysLeft} days left`}
          />
        </Panel>
        <Panel className="portal-tile hp-rise p-5" style={tile("sky", 3)}>
          {showRates ? (
            <Stat label={p.billing_type === "fixed" ? "Fixed price" : "Billable value"} value={money(p.billable_amount_cents, ctx.workspace.currency)} sub={p.billing_type === "fixed" ? "Agreed price for the project" : "Billable time × rate"} />
          ) : (
            <Stat label="Billable time" value={duration(p.billable_seconds)} />
          )}
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHeader title="Tasks" description="Optional. Break the project into pieces people can track against." />
          <TasksPanel
            slug={ws}
            projectId={p.id}
            people={people}
            canManage={can(ctx.role, "tasks.manage")}
            currentUserId={data.user.id}
            tasks={data.tasks.map((t) => ({
              id: t.id,
              name: t.name,
              status: t.status,
              assigneeId: t.assignee_id,
              assigneeName: t.assignee_name,
              estimateMinutes: t.estimate_minutes,
              trackedSeconds: t.tracked_seconds,
            }))}
          />
        </Panel>
        <div className="grid content-start gap-6">
          <Panel className="p-5">
            <h2 className="mb-3 text-[15px] font-semibold">Billable split</h2>
            <BillableSplit billable={p.billable_seconds} total={p.tracked_seconds} />
          </Panel>
          <Panel>
            <PanelHeader title="People" description={p.visibility === "members" ? "Only these people can track here." : "Assigned people. Everyone in the workspace can track here."} />
            <ul className="px-2 pb-3">
              {p.members.length === 0 ? (
                <li className="px-3 pb-2 text-sm text-muted">Nobody assigned yet.</li>
              ) : (
                p.members.map((m) => (
                  <li key={m.user_id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <Avatar name={m.name} size={26} /> {m.name}
                  </li>
                ))
              )}
            </ul>
          </Panel>
        </div>
      </div>

      <section className="grid gap-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">
          <CalendarClock className="h-4 w-4 text-subtle" /> Recent time <span className="font-normal text-muted">(last 60 days)</span>
        </h2>
        {data.entries.length === 0 ? (
          <Panel>
            <EmptyState title="No time on this project yet" body="Pick this project in the timer to start." className="py-10" />
          </Panel>
        ) : (
          <EntriesList
            slug={ws}
            entries={data.entries}
            projects={data.projects}
            tasks={data.allTasks}
            currentUserId={data.user.id}
            canEditOthers={can(ctx.role, "time.edit_all")}
            showPerson={can(ctx.role, "time.view_all")}
          />
        )}
      </section>
    </div>
  );
}
