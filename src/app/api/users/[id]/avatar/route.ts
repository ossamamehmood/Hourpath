import { getSessionUser } from "@/server/auth/session";
import { withUser } from "@/server/db/context";
import { jsonError } from "@/server/route";
import { readAvatar } from "@/server/services/profile";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A profile photo, for signed-in people who share a workspace with its owner
 * (enforced by Row Level Security in readAvatar). URLs carry ?v=<version>,
 * so the browser can cache each version privately.
 */
export async function GET(_req: Request, { params }: RouteContext<"/api/users/[id]/avatar">) {
  const { id } = await params;
  if (!UUID.test(id)) return jsonError(404, "Not found.");
  const viewer = await getSessionUser();
  if (!viewer) return jsonError(401, "Sign in first.");
  const row = await withUser(viewer.id, (tx) => readAvatar(tx, id));
  if (!row) return jsonError(404, "Not found.");
  return new Response(new Uint8Array(row.avatar), {
    headers: {
      "Content-Type": row.avatar_mime,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
