import { createPglite, migrate, __setDb, type Database } from "@/server/db";
import { __internal, withSystem, withUser } from "@/server/db/context";
import { hashPassword } from "@/server/crypto";
import { createWorkspace, loadCtx, type WsCtx } from "@/server/services/workspace";
import type { Role } from "@/lib/roles";

export async function setupDb(): Promise<Database> {
  const db = await createPglite();
  await migrate(db);
  __setDb(db);
  __internal.reset();
  return db;
}

let counter = 0;
export async function makeUser(name = "Test User") {
  counter += 1;
  const email = `user${counter}-${Math.random().toString(36).slice(2, 7)}@example.test`;
  const hash = await hashPassword("correct horse battery");
  const row = await withSystem((tx) =>
    tx.one<{ id: string }>(
      `INSERT INTO users (email, name, password_hash, timezone, email_verified_at) VALUES ($1,$2,$3,'UTC', now()) RETURNING id`,
      [email, name, hash],
    ),
  );
  return { id: row!.id, email, name };
}

export async function makeWorkspace(ownerId: string, name = "Studio") {
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]/g, "")}-${Math.random().toString(36).slice(2, 7)}`;
  await withUser(ownerId, (tx) => createWorkspace(tx, ownerId, { name, slug, timezone: "UTC", currency: "USD", weekStart: 1 }));
  return slug;
}

export async function addMember(slug: string, userId: string, role: Role, clientId?: string) {
  await withSystem(async (tx) => {
    const ws = await tx.one<{ id: string }>(`SELECT id FROM workspaces WHERE slug = $1`, [slug]);
    await tx.q(`INSERT INTO memberships (workspace_id, user_id, role, client_id) VALUES ($1,$2,$3,$4)`, [ws!.id, userId, role, clientId ?? null]);
  });
}

/** Run fn inside a user transaction with a loaded workspace context. */
export function asUser<T>(userId: string, slug: string, fn: (tx: Parameters<Parameters<typeof withUser>[1]>[0], ctx: WsCtx) => Promise<T>) {
  return withUser(userId, async (tx) => {
    const ctx = await loadCtx(tx, userId, slug);
    if (!ctx) throw new Error(`no access to ${slug}`);
    return fn(tx, ctx);
  });
}

export const rid = () => crypto.randomUUID();

export function hoursAgo(h: number) {
  return new Date(Date.now() - h * 3600_000);
}
