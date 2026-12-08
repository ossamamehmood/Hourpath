import { requirePermission, pageQuery } from "@/server/pages/context";
import { PageHeader, Panel, EmptyState } from "@/components/ui/misc";
import { dateTimeIn } from "@/lib/format";

export const metadata = { title: "Activity log" };

const LABEL: Record<string, string> = {
  "workspace.created": "created the workspace",
  "workspace.updated": "changed workspace settings",
  "screenshots.settings_changed": "changed the screen capture policy",
  "member.invited": "invited someone",
  "member.invite_revoked": "withdrew an invitation",
  "member.joined": "joined the workspace",
  "member.role_changed": "changed someone's role",
  "member.deactivated": "removed someone's access",
  "member.reactivated": "restored someone's access",
  "member.left": "left the workspace",
  "workspace.ownership_transferred": "handed the workspace to a new owner",
  "export.backup": "downloaded an encrypted backup",
  "workspace.restored": "restored the workspace from a backup",
  "client.created": "added a client",
  "client.updated": "edited a client",
  "client.archived": "archived a client",
  "client.restored": "restored a client",
  "project.created": "created a project",
  "project.updated": "edited a project",
  "project.archived": "archived a project",
  "project.restored": "restored a project",
  "time.edited_for_other": "edited someone else's time",
  "time.deleted_for_other": "deleted someone else's time",
  "time.slot_deleted": "deleted a 10-minute slot",
  "slot.commented": "commented on a slot",
  "slot.removal_requested": "asked for a slot to be removed",
  "slot.removal_accepted": "removed a slot on request",
  "slot.removal_declined": "kept a slot after a removal request",
  "client.week_approved": "approved a week as the client",
  "client.week_changes_requested": "asked for changes to a week",
  "client.week_reopened": "reopened a week they'd signed off",
  "timesheet.submitted": "submitted a timesheet",
  "timesheet.approved": "approved a timesheet",
  "timesheet.rejected": "reviewed a timesheet",
  "share.created": "created a client link",
  "share.revoked": "revoked a client link",
  "screenshot.deleted": "deleted a capture",
  "export.csv": "exported a CSV",
  "export.pdf": "exported a PDF",
};

export default async function ActivityPage({ params }: PageProps<"/app/[ws]/activity">) {
  const { ws } = await params;
  const ctx = await requirePermission(ws, "audit.view");
  const rows = await pageQuery(ws, (tx) =>
    tx.q<{ id: string; action: string; created_at: Date; actor: string | null; metadata: Record<string, unknown>; target_type: string | null }>(
      `SELECT a.id, a.action, a.created_at, u.name AS actor, a.metadata, a.target_type
         FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id
        WHERE a.workspace_id = $1 ORDER BY a.created_at DESC LIMIT 200`,
      [ctx.workspace.id],
    ),
  );
  return (
    <div className="grid gap-6">
      <PageHeader eyebrow="Security" title="Activity log" description="The last 200 sensitive actions in this workspace. Entries can't be edited or deleted from the app." />
      <Panel>
        {rows.length === 0 ? (
          <EmptyState title="No activity yet" />
        ) : (
          <ol className="divide-y divide-[var(--line)]">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-5 py-3 text-sm">
                <span className="w-40 shrink-0 font-mono text-xs text-subtle">{dateTimeIn(r.created_at, ctx.workspace.timezone)}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{r.actor ?? "Someone"}</span> <span className="text-muted">{LABEL[r.action] ?? r.action}</span>
                  {r.action === "member.role_changed" && typeof r.metadata.to === "string" && <span className="text-muted"> to {String(r.metadata.to).replace("_", " ")}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  );
}
