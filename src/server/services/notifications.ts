import "server-only";
import type { Tx } from "../db";

export async function notify(tx: Tx, n: { workspaceId: string; userId: string; kind: string; title: string; href?: string }) {
  await tx.q(`INSERT INTO notifications (workspace_id, user_id, kind, title, href) VALUES ($1,$2,$3,$4,$5)`, [
    n.workspaceId,
    n.userId,
    n.kind,
    n.title.slice(0, 200),
    n.href ?? null,
  ]);
}

export async function listNotifications(tx: Tx, userId: string, workspaceId: string) {
  return tx.q<{ id: string; kind: string; title: string; href: string | null; read_at: Date | null; created_at: Date }>(
    `SELECT id, kind, title, href, read_at, created_at FROM notifications
      WHERE user_id = $1 AND workspace_id = $2 ORDER BY created_at DESC LIMIT 30`,
    [userId, workspaceId],
  );
}

export async function markAllRead(tx: Tx, userId: string, workspaceId: string) {
  await tx.q(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND workspace_id = $2 AND read_at IS NULL`, [userId, workspaceId]);
}
