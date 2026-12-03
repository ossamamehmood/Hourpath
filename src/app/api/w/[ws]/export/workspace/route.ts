import { routeWorkspace } from "@/server/route";
import { exportWorkspace } from "@/server/services/workspace-export";

export const runtime = "nodejs";

/** Downloads the whole workspace as JSON (owners and admins). */
export async function GET(_req: Request, { params }: RouteContext<"/api/w/[ws]/export/workspace">) {
  const { ws } = await params;
  const res = await routeWorkspace(ws, (tx, ctx) => exportWorkspace(tx, ctx));
  if (res instanceof Response) return res;
  const date = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(res, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="hourpath-${ws}-${date}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
