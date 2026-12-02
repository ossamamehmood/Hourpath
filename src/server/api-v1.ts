import "server-only";
import { withUser } from "./db/context";
import type { Tx } from "./db";
import { authenticateDevice, type DeviceAuth } from "./services/devices";
import { loadCtx, type WsCtx } from "./services/workspace";
import { rateLimit, RateLimitError } from "./rate-limit";
import { ForbiddenError, NotFoundError, UserError } from "./errors";

/**
 * Shared plumbing for the desktop API (/api/v1).
 *
 * These endpoints authenticate with a bearer token only. They never read the
 * session cookie, so a web page can't ride a signed-in browser into them
 * (no CSRF), and no CORS headers are sent, so browsers can't call them at all.
 */

export const API_VERSION = 1;
const NO_STORE = { "Cache-Control": "no-store" };

export function apiJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

export function apiError(status: number, code: string, message: string) {
  return apiJson({ error: { code, message } }, status);
}

export function errorResponse(err: unknown) {
  if (err instanceof RateLimitError) return apiError(429, "rate_limited", err.message);
  if (err instanceof ForbiddenError) return apiError(403, "forbidden", err.message || "You don't have access to that.");
  if (err instanceof NotFoundError) return apiError(404, "not_found", err.message);
  if (err instanceof UserError) return apiError(409, "rejected", err.message);
  console.error("[api/v1]", err);
  return apiError(500, "server_error", "Something went wrong.");
}

export async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 64_000): Promise<T | null> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) return null;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return null;
    const v = JSON.parse(text);
    return v && typeof v === "object" ? (v as T) : null;
  } catch {
    return null;
  }
}

async function authed(req: Request): Promise<DeviceAuth | Response> {
  const auth = await authenticateDevice(req.headers.get("authorization"), req.headers.get("x-hourpath-version"));
  if (!auth) return apiError(401, "unauthorized", "Sign in again.");
  // Generous: a tracker sends roughly 20 requests an hour.
  if (!(await rateLimit(`api:${auth.deviceId}`, 1200, 3600))) return apiError(429, "rate_limited", "Too many requests. Slow down.");
  return auth;
}

/** A device-authenticated request with no workspace. */
export async function withDevice(req: Request, fn: (tx: Tx, auth: DeviceAuth) => Promise<unknown>) {
  const auth = await authed(req);
  if (auth instanceof Response) return auth;
  try {
    const res = await withUser(auth.userId, (tx) => fn(tx, auth));
    return res instanceof Response ? res : apiJson(res);
  } catch (err) {
    return errorResponse(err);
  }
}

/** A device-authenticated request inside one workspace the person belongs to. */
export async function withDeviceWorkspace(
  req: Request,
  slug: string,
  fn: (tx: Tx, ctx: WsCtx, auth: DeviceAuth) => Promise<unknown>,
  status = 200,
) {
  const auth = await authed(req);
  if (auth instanceof Response) return auth;
  try {
    const res = await withUser(auth.userId, async (tx) => {
      const ctx = await loadCtx(tx, auth.userId, slug);
      if (!ctx) throw new NotFoundError("Workspace");
      return fn(tx, ctx, auth);
    });
    return res instanceof Response ? res : apiJson(res, status);
  } catch (err) {
    return errorResponse(err);
  }
}
