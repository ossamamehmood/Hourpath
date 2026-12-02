import { routeWorkspace, jsonError } from "@/server/route";
import { readScreenshot } from "@/server/services/screenshots";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: RouteContext<"/api/w/[ws]/captures/[id]">) {
  const { ws, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return jsonError(404, "Not found.");
  const res = await routeWorkspace(ws, (tx, ctx) => readScreenshot(tx, ctx, id));
  if (res instanceof Response) return res;
  return new Response(new Uint8Array(res.body), {
    headers: {
      "Content-Type": res.mime,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
