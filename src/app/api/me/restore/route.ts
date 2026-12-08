import { getSessionUser } from "@/server/auth/session";
import { BACKUP_MAX_BYTES } from "@/server/backup";
import { withSystem } from "@/server/db/context";
import { isEmailConfigured } from "@/server/email";
import { UserError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { jsonError, sameOrigin } from "@/server/route";
import { restoreWorkspace } from "@/server/services/workspace-backup";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Restores an encrypted .hourpath backup as a new workspace (multipart field "backup"). */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError(403, "Cross-site request blocked.");
  const user = await getSessionUser();
  if (!user) return jsonError(401, "Sign in first.");
  if (!(await rateLimit(`restore:${user.id}`, 10, 3600))) return jsonError(429, "Too many tries. Wait a while and try again.");
  if (Number(req.headers.get("content-length") ?? 0) > BACKUP_MAX_BYTES + 64 * 1024) return jsonError(413, "That file is too large to be a HourPath backup.");
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("backup");
  if (!(file instanceof Blob)) return jsonError(400, "Choose a .hourpath backup file.");
  if (file.size > BACKUP_MAX_BYTES) return jsonError(413, "That file is too large to be a HourPath backup.");
  try {
    const res = await withSystem(async (tx) =>
      restoreWorkspace(tx, { id: user.id, email: user.email, emailVerified: user.emailVerified || !isEmailConfigured() }, Buffer.from(await file.arrayBuffer())),
    );
    return Response.json(res, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof UserError) return jsonError(422, err.message);
    console.error("[restore]", err);
    return jsonError(500, "Couldn't restore that backup. Nothing was changed.");
  }
}
