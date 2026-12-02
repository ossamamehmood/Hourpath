import "server-only";
import { getSessionUser } from "./auth/session";
import { withUser } from "./db/context";
import type { Tx } from "./db";
import { loadCtx, type WsCtx } from "./services/workspace";
import { UserError, ForbiddenError, NotFoundError } from "./errors";

/** JSON error helper for route handlers. */
export function jsonError(status: number, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Same-origin check for state-changing route handlers (CSRF defence). */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function routeWorkspace<T>(slug: string, fn: (tx: Tx, ctx: WsCtx) => Promise<T>): Promise<T | Response> {
  const user = await getSessionUser();
  if (!user) return jsonError(401, "Sign in first.");
  try {
    return await withUser(user.id, async (tx) => {
      const ctx = await loadCtx(tx, user.id, slug);
      if (!ctx) throw new NotFoundError("Workspace");
      return fn(tx, ctx);
    });
  } catch (err) {
    if (err instanceof ForbiddenError) return jsonError(403, err.message);
    if (err instanceof NotFoundError) return jsonError(404, err.message);
    if (err instanceof UserError) return jsonError(409, err.message);
    console.error("[route]", err);
    return jsonError(500, "Something went wrong.");
  }
}
