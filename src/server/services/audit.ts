import "server-only";
import type { Tx } from "../db";

export type AuditAction =
  | "auth.signup"
  | "auth.login"
  | "auth.login_failed"
  | "auth.logout"
  | "auth.email_verified"
  | "auth.password_reset_requested"
  | "auth.password_reset"
  | "auth.password_changed"
  | "device.signed_in"
  | "device.approved"
  | "device.denied"
  | "device.revoked"
  | "account.deleted"
  | "workspace.created"
  | "workspace.updated"
  | "workspace.deleted"
  | "member.invited"
  | "member.invite_revoked"
  | "member.joined"
  | "member.role_changed"
  | "member.deactivated"
  | "member.left"
  | "workspace.ownership_transferred"
  | "member.reactivated"
  | "member.removed"
  | "client.created"
  | "client.updated"
  | "client.archived"
  | "client.restored"
  | "project.created"
  | "project.updated"
  | "project.rate_applied"
  | "project.archived"
  | "project.restored"
  | "time.edited_for_other"
  | "time.deleted_for_other"
  | "time.slot_deleted"
  | "export.workspace"
  | "export.backup"
  | "workspace.restored"
  | "invoice.created"
  | "invoice.updated"
  | "invoice.issued"
  | "invoice.paid"
  | "invoice.unpaid"
  | "invoice.voided"
  | "invoice.deleted"
  | "timer.autostopped"
  | "slot.commented"
  | "slot.removal_requested"
  | "slot.removal_accepted"
  | "slot.removal_declined"
  | "client.week_approved"
  | "client.week_changes_requested"
  | "client.week_reopened"
  | "timesheet.submitted"
  | "timesheet.approved"
  | "timesheet.rejected"
  | "share.created"
  | "share.updated"
  | "share.revoked"
  | "share.viewed"
  | "screenshots.settings_changed"
  | "screenshot.deleted"
  | "export.csv"
  | "export.pdf";

export async function audit(
  tx: Tx,
  e: {
    workspaceId?: string | null;
    actorId?: string | null;
    action: AuditAction;
    targetType?: string;
    targetId?: string;
    metadata?: Record<string, unknown>;
    ipHash?: string;
  },
) {
  await tx.q(
    `INSERT INTO audit_events (workspace_id, actor_id, action, target_type, target_id, metadata, ip_hash)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [
      e.workspaceId ?? null,
      e.actorId ?? null,
      e.action,
      e.targetType ?? null,
      e.targetId ?? null,
      JSON.stringify(e.metadata ?? {}),
      e.ipHash ?? null,
    ],
  );
}
