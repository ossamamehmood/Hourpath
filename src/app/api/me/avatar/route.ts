import { getSessionUser } from "@/server/auth/session";
import { withUser } from "@/server/db/context";
import { UserError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { jsonError, sameOrigin } from "@/server/route";
import { AVATAR_MAX_BYTES, removeAvatar, setAvatar } from "@/server/services/profile";

export const runtime = "nodejs";

/** Upload your own profile photo (multipart field "photo"). */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError(403, "Cross-site request blocked.");
  const user = await getSessionUser();
  if (!user) return jsonError(401, "Sign in first.");
  if (!(await rateLimit(`avatar:${user.id}`, 20, 3600))) return jsonError(429, "Too many uploads. Try again later.");
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("photo");
  if (!(file instanceof Blob)) return jsonError(400, "No photo.");
  if (file.size > AVATAR_MAX_BYTES) return jsonError(413, "That photo is too large. Try a smaller one.");
  try {
    const version = await withUser(user.id, async (tx) => setAvatar(tx, user.id, Buffer.from(await file.arrayBuffer())));
    return Response.json({ version }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof UserError) return jsonError(415, err.message);
    console.error("[avatar]", err);
    return jsonError(500, "Couldn't save your photo.");
  }
}

export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return jsonError(403, "Cross-site request blocked.");
  const user = await getSessionUser();
  if (!user) return jsonError(401, "Sign in first.");
  await withUser(user.id, (tx) => removeAvatar(tx, user.id));
  return new Response(null, { status: 204 });
}
