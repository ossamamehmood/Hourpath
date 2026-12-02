import "server-only";
import { getDb, type Database, type Tx } from "./index";

/**
 * Every database access goes through one of these entry points. They:
 *  1. switch to the non-privileged `hourpath_app` role (when available), so
 *     Row Level Security can't be bypassed by the connection's own role
 *  2. set the Postgres settings the RLS policies read
 * See db/migrations/0001_init.sql (RLS section) and docs/SECURITY.md.
 */

const state = globalThis as unknown as { __hpRole?: Promise<boolean> };

async function canUseAppRole(db: Database) {
  if (!state.__hpRole) {
    state.__hpRole = db
      .transaction(async (tx) => {
        await tx.q(`SET LOCAL ROLE hourpath_app`);
        return true;
      })
      .catch(() => {
        console.warn("[db] hourpath_app role not available; relying on FORCE ROW LEVEL SECURITY only");
        return false;
      });
  }
  return state.__hpRole;
}

async function begin(tx: Tx, db: Database) {
  if (await canUseAppRole(db)) await tx.q(`SET LOCAL ROLE hourpath_app`);
}

/** System context: auth flows, public share links, retention jobs. */
export async function withSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const db = await getDb();
  const useRole = await canUseAppRole(db);
  return db.transaction(async (tx) => {
    if (useRole) await tx.q(`SET LOCAL ROLE hourpath_app`);
    await tx.q(`SELECT set_config('hp.bypass', 'on', true), set_config('hp.user_id', '', true), set_config('hp.workspace_ids', '', true)`);
    return fn(tx);
  });
}

/** User context: RLS limits every query to the user's active workspaces. */
export async function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const db = await getDb();
  const useRole = await canUseAppRole(db);
  return db.transaction(async (tx) => {
    if (useRole) await tx.q(`SET LOCAL ROLE hourpath_app`);
    await setUserScope(tx, userId);
    return fn(tx);
  });
}

async function setUserScope(tx: Tx, userId: string) {
  await tx.q(`SELECT set_config('hp.bypass', 'on', true)`);
  const rows = await tx.q<{ workspace_id: string }>(
    `SELECT workspace_id FROM memberships WHERE user_id = $1 AND status = 'active'`,
    [userId],
  );
  await tx.q(
    `SELECT set_config('hp.user_id', $1, true), set_config('hp.workspace_ids', $2, true), set_config('hp.bypass', '', true)`,
    [userId, rows.map((r) => r.workspace_id).join(",")],
  );
}

/** Re-read memberships inside an open user transaction (after creating a workspace or accepting an invite). */
export async function refreshWorkspaceScope(tx: Tx, userId: string) {
  await setUserScope(tx, userId);
}

/** Exposed for tests that need to assert role behaviour. */
export const __internal = { begin, canUseAppRole, reset: () => (state.__hpRole = undefined) };
