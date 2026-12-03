import Link from "next/link";
import { FolderKanban } from "lucide-react";
import { pageQuery } from "@/server/pages/context";
import { listClients, listMembers, listProjects } from "@/server/services/workspace";
import { can } from "@/lib/roles";
import { duration, money } from "@/lib/format";
import { Badge, EmptyState, PageHeader, Panel, Progress, ProjectDot, Table, Td, Th } from "@/components/ui/misc";
import { NewProjectButton } from "./new-project";

export const metadata = { title: "Projects" };

export default async function ProjectsPage({ params, searchParams }: PageProps<"/app/[ws]/projects">) {
  const { ws } = await params;
  const { archived } = await searchParams;
  const showArchived = archived === "1";
  const data = await pageQuery(ws, async (tx, ctx) => ({
    ctx,
    projects: await listProjects(tx, ctx, { includeArchived: showArchived }),
    clients: ctx.role === "client_viewer" ? [] : await listClients(tx, ctx),
    members: can(ctx.role, "projects.manage") ? await listMembers(tx, ctx) : [],
  }));
  const { ctx } = data;
  const manage = can(ctx.role, "projects.manage");
  const showRates = can(ctx.role, "rates.view");
  const list = showArchived ? data.projects.filter((p) => p.archived_at) : data.projects;
  const people = data.members.filter((m) => m.status === "active" && m.role !== "client_viewer").map((m) => ({ id: m.user_id, name: m.name }));

  return (
    <div>
      <PageHeader
        eyebrow="Projects"
        title={showArchived ? "Archived projects" : "Projects"}
        description="Every hour belongs to a project. Budgets and deadlines keep the work honest."
        actions={
          <>
            <Link href={`/app/${ws}/projects${showArchived ? "" : "?archived=1"}`} className="text-sm text-muted hover:text-fg">
              {showArchived ? "Show active" : "Show archived"}
            </Link>
            {manage && <NewProjectButton slug={ws} clients={data.clients.map((c) => ({ id: c.id, name: c.name }))} people={people} currency={ctx.workspace.currency} showRates={showRates} />}
          </>
        }
      />
      <Panel>
        {list.length === 0 ? (
          <EmptyState
            icon={<FolderKanban className="h-6 w-6" />}
            title={showArchived ? "Nothing archived" : "No projects yet"}
            body={showArchived ? "Archived projects keep their time and reports." : manage ? "Create your first project to start organising time." : "You haven't been added to any projects yet."}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Project</Th>
                <Th className="hidden md:table-cell">Client</Th>
                <Th className="text-right">Tracked</Th>
                <Th className="hidden w-56 lg:table-cell">Budget</Th>
                {showRates && <Th className="hidden text-right sm:table-cell">Billable value</Th>}
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const budget = p.budget_minutes ? p.budget_minutes * 60 : null;
                const used = budget ? p.tracked_seconds / budget : p.budget_cents ? p.billable_amount_cents / p.budget_cents : null;
                return (
                  <tr key={p.id} className="group transition-colors hover:bg-[color-mix(in_oklab,var(--signal-500)_8%,var(--bg-raised))]">
                    <Td>
                      <Link href={`/app/${ws}/projects/${p.id}`} className="flex items-center gap-2.5 font-medium">
                        <ProjectDot color={p.color} />
                        <span className="truncate">{p.name}</span>
                        {!p.billable && <Badge tone="outline">Non-billable</Badge>}
                        {p.visibility === "members" && <Badge>Assigned only</Badge>}
                      </Link>
                    </Td>
                    <Td className="hidden text-muted md:table-cell">{p.client_name ?? "Internal"}</Td>
                    <Td className="text-right tabular">{duration(p.tracked_seconds)}</Td>
                    <Td className="hidden lg:table-cell">
                      {used == null ? (
                        <span className="text-xs text-subtle">No budget</span>
                      ) : (
                        <div className="grid gap-1">
                          <Progress value={used} max={1} tone={used >= 1 ? "danger" : used >= 0.8 ? "warning" : "accent"} label="Budget used" />
                          <span className="text-xs text-muted">{Math.round(used * 100)}% used</span>
                        </div>
                      )}
                    </Td>
                    {showRates && <Td className="hidden text-right tabular sm:table-cell">{money(p.billable_amount_cents, ctx.workspace.currency)}</Td>}
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
