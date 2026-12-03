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

/**
 * Emails notifications that haven't been emailed yet (system context, after
 * the request that made them has committed). Does nothing until email is
 * set up; notifications older than a day are never emailed late.
 */
export async function flushNotificationEmails(tx: Tx, limit = 50) {
  const { isEmailConfigured, sendEmail } = await import("../email");
  if (!isEmailConfigured()) return { sent: 0 };
  const { notificationEmail } = await import("../email-templates");
  const { appUrl } = await import("../request");
  const rows = await tx.q<{ id: string; kind: string; title: string; href: string | null; email: string; workspace: string; wants: boolean }>(
    `SELECT n.id, n.kind, n.title, n.href, u.email, w.name AS workspace, u.email_notifications AS wants
       FROM notifications n JOIN users u ON u.id = n.user_id JOIN workspaces w ON w.id = n.workspace_id
      WHERE n.emailed_at IS NULL AND n.created_at > now() - interval '1 day' AND u.deleted_at IS NULL
      ORDER BY n.created_at
      LIMIT $1
      FOR UPDATE OF n SKIP LOCKED`,
    [limit],
  );
  let sent = 0;
  for (const r of rows) {
    // Mark first, so a slow or failed send is never repeated.
    await tx.q(`UPDATE notifications SET emailed_at = now() WHERE id = $1`, [r.id]);
    if (!r.wants || !r.email) continue;
    const mail = notificationEmail({ kind: r.kind, title: r.title, href: r.href, workspace: r.workspace, to: r.email, baseUrl: appUrl() });
    if (!mail) continue;
    const res = await sendEmail(mail).catch(() => ({ ok: false as const, reason: "send failed" }));
    if (res.ok) sent += 1;
  }
  return { sent };
}
