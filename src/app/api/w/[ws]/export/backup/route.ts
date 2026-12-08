import { getSessionUser } from "@/server/auth/session";
import { rateLimit } from "@/server/rate-limit";
import { jsonError, routeWorkspace } from "@/server/route";
import { backupWorkspace } from "@/server/services/workspace-backup";

export const runtime = "nodejs";

/** Downloads the whole workspace as an encrypted .hourpath backup (owners and admins). */
export async function GET(_req: Request, { params }: RouteContext<"/api/w/[ws]/export/backup">) {
  const { ws } = await params;
  const user = await getSessionUser();
  if (!user) return jsonError(401, "Sign in first.");
  if (!(await rateLimit(`backup:${user.id}`, 10, 3600))) return jsonError(429, "Too many backups in a short time. Try again later.");
  const res = await routeWorkspace(ws, (tx, ctx) => backupWorkspace(tx, ctx));
  if (res instanceof Response) return res;
  const date = res.header.exported_at.slice(0, 10);
  return new Response(new Uint8Array(res.bytes), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="hourpath-${ws}-${date}.hourpath"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
