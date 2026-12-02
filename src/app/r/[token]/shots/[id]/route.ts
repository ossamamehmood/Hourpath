import { cookies } from "next/headers";
import { hmac } from "@/server/crypto";
import { withSystem } from "@/server/db/context";
import { readSharedScreenshot } from "@/server/services/share";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;

/**
 * A screenshot shown on a client share link. Every request re-checks the
 * link (live, unlocked, sharing screenshots) and that the screenshot belongs
 * to one of the link's own entries.
 */
export async function GET(req: Request, { params }: RouteContext<"/r/[token]/shots/[id]">) {
  const { token, id } = await params;
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
  if (!TOKEN.test(token) || !UUID.test(id)) return notFound();
  const jar = await cookies();
  const unlocked = jar.get(`hp_r_${hmac(token).slice(0, 16)}`)?.value === hmac(`unlock:${token}`);
  const variant = new URL(req.url).searchParams.get("size") === "thumb" ? "thumb" : "full";
  const shot = await withSystem((tx) => readSharedScreenshot(tx, token, unlocked, id, variant));
  if (!shot) return notFound();
  return new Response(new Uint8Array(shot.body), {
    headers: {
      "Content-Type": shot.mime,
      "Cache-Control": "private, max-age=600",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
      "Content-Disposition": "inline",
    },
  });
}
