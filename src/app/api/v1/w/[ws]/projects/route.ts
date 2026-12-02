import { withDeviceWorkspace } from "@/server/api-v1";
import { listProjects, listTasks } from "@/server/services/workspace";
import { can } from "@/lib/roles";

export const runtime = "nodejs";

/** Projects (and open tasks) this person can track time on, for the app's picker. */
export async function GET(req: Request, { params }: RouteContext<"/api/v1/w/[ws]/projects">) {
  const { ws } = await params;
  return withDeviceWorkspace(req, ws, async (tx, ctx) => {
    if (!can(ctx.role, "time.track")) return { projects: [] };
    const [projects, tasks] = await Promise.all([listProjects(tx, ctx), listTasks(tx, ctx)]);
    return {
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        clientName: p.client_name,
        billable: p.billable,
        tasks: tasks
          .filter((t) => t.project_id === p.id && t.status === "open")
          .map((t) => ({ id: t.id, name: t.name })),
      })),
    };
  });
}
