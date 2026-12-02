import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import type { Tx } from "../db";
import { withUser } from "../db/context";
import { requireUser, type SessionUser } from "../auth/session";
import { loadCtx, listMyWorkspaces, type WsCtx } from "../services/workspace";
import { can, type Permission } from "@/lib/roles";

/** Loads the signed-in user and their workspace context for a page. */
export const pageContext = cache(async (slug: string): Promise<{ user: SessionUser; ctx: WsCtx }> => {
  const user = await requireUser(`/app/${slug}`);
  const ctx = await withUser(user.id, (tx) => loadCtx(tx, user.id, slug));
  if (!ctx) notFound();
  return { user, ctx };
});

/** Run read queries for a page inside the user's RLS scope. */
export async function pageQuery<T>(slug: string, fn: (tx: Tx, ctx: WsCtx, user: SessionUser) => Promise<T>): Promise<T> {
  const { user, ctx } = await pageContext(slug);
  return withUser(user.id, (tx) => fn(tx, ctx, user));
}

export async function requirePermission(slug: string, permission: Permission) {
  const { ctx } = await pageContext(slug);
  if (!can(ctx.role, permission)) redirect(`/app/${slug}`);
  return ctx;
}

export const myWorkspaces = cache(async (userId: string) => withUser(userId, (tx) => listMyWorkspaces(tx, userId)));
