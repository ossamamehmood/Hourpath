import { routeWorkspace, jsonError } from "@/server/route";
import { readScreenshot } from "@/server/services/screenshots";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: RouteContext<"/api/w/[ws]/captures/[id]">) {
  const { ws, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return jsonError(404, "Not found.");
  const res = await routeWorkspace(ws, (tx, ctx) => readScreenshot(tx, ctx, id, new URL(req.url).searchParams.get("size") === "thumb" ? "thumb" : "full"));
  if (res instanceof Response) return res;
  return new Response(new Uint8Array(res.body), {
    headers: {
      "Content-Type": res.mime,
      // Screenshots never change; cache privately for a while so galleries load fast.
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
