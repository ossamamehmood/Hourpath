import "server-only";
import { after } from "next/server";
import { isEmailConfigured } from "./email";
import { flushNotificationEmails } from "./services/notifications";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { fieldErrors } from "@/lib/validation";
import type { Tx } from "./db";
import { withSystem, withUser } from "./db/context";
import { getSessionUser } from "./auth/session";
import { fromDbError, UserError } from "./errors";
import { RateLimitError } from "./rate-limit";
import { loadCtx, type WsCtx } from "./services/workspace";
import { requestMeta } from "./request";
import type { ActionState } from "@/lib/action-state";

export type { ActionState };

/** Wraps a server action body: maps known errors to form state, rethrows redirects. */
export async function runAction(fn: () => Promise<ActionState | void>): Promise<ActionState> {
  try {
    return (await fn()) ?? { ok: true, at: Date.now() };
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof ZodError) return { ok: false, fieldErrors: fieldErrors(err), error: "Check the highlighted fields.", at: Date.now() };
    if (err instanceof UserError) {
      return { ok: false, error: err.message, fieldErrors: err.field ? { [err.field]: err.message } : undefined, at: Date.now() };
    }
    if (err instanceof RateLimitError) return { ok: false, error: err.message, at: Date.now() };
    const friendly = fromDbError(err);
    if (friendly) return { ok: false, error: friendly.message, at: Date.now() };
    console.error("[action] unexpected error", err);
    return { ok: false, error: "Something went wrong on our side. Please try again.", at: Date.now() };
  }
}

/** Runs fn as the signed-in user inside the given workspace (RLS scoped). */
export async function inWorkspace<T>(slug: string, fn: (tx: Tx, ctx: WsCtx) => Promise<T>): Promise<T> {
  const user = await getSessionUser();
  if (!user) throw new UserError("Your session has ended. Sign in again.");
  const meta = await requestMeta();
  const result = await withUser(user.id, async (tx) => {
    const ctx = await loadCtx(tx, user.id, slug);
    if (!ctx) throw new UserError("You don't have access to this workspace.");
    ctx.ipHash = meta.ipHash;
    return fn(tx, ctx);
  });
  // Once the change has committed, email any notifications it made (only when email is set up).
  if (isEmailConfigured()) {
    after(() => withSystem((tx) => flushNotificationEmails(tx)).catch((err) => console.error("[email] flush failed", err)));
  }
  return result;
}

export function str(fd: FormData, key: string) {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
}

export function bool(fd: FormData, key: string) {
  const v = fd.get(key);
  return v === "on" || v === "true" || v === "1";
}
