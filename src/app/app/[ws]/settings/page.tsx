import { requirePermission } from "@/server/pages/context";
import { can } from "@/lib/roles";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { CaptureForm, DeleteWorkspaceForm, GeneralForm, PortalForm } from "./settings-forms";
import { isVaultConfigured } from "@/server/vault";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ params }: PageProps<"/app/[ws]/settings">) {
  const { ws } = await params;
  const ctx = await requirePermission(ws, "workspace.manage");
  const w = ctx.workspace;
  const values = {
    name: w.name,
    timezone: w.timezone,
    currency: w.currency,
    weekStart: w.week_start,
    defaultRateCents: w.default_rate_cents,
    requireApproval: w.require_timesheet_approval,
    screenshotsEnabled: w.screenshots_enabled,
    interval: w.screenshot_interval_min,
    retention: w.screenshot_retention_days,
    trackActivity: w.track_activity,
    trackApps: w.track_apps,
    trackWindowTitles: w.track_window_titles,
    allowSlotDelete: w.allow_slot_delete,
    portalDetails: w.client_portal_details,
    portalAmounts: w.client_portal_amounts,
  };
  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeader eyebrow="Settings" title="Workspace settings" description="Changes apply to everyone in this workspace." />
      <Panel>
        <PanelHeader title="General" />
        <div className="px-5 pb-5">
          <GeneralForm slug={ws} w={values} />
        </div>
      </Panel>
      <Panel>
        <PanelHeader
          title="Tracking"
          description="What HourPath records while someone's timer runs. Everyone is told when this changes. HourPath never records which keys are pressed, typed text or browsing history."
        />
        <div className="px-5 pb-5">
          {isVaultConfigured() ? <CaptureForm slug={ws} w={values} /> : <p className="text-sm text-warning">Screen capture needs an encryption key configured on the server before it can be turned on.</p>}
        </div>
      </Panel>
      <Panel>
        <PanelHeader
          title="Client portal"
          description="What people you invite as client viewers see. They always see hours, people and descriptions for their own client's projects, can approve weeks, and can comment on slots."
        />
        <div className="px-5 pb-5">
          <PortalForm slug={ws} w={values} />
        </div>
      </Panel>
      {can(ctx.role, "workspace.delete") && (
        <Panel className="border-[color-mix(in_oklab,var(--danger)_35%,transparent)]">
          <PanelHeader title="Delete workspace" description="Permanently deletes every client, project, time entry, share link and capture in this workspace. This can't be undone. Export your reports first." />
          <div className="px-5 pb-5">
            <DeleteWorkspaceForm slug={ws} name={w.name} />
          </div>
        </Panel>
      )}
    </div>
  );
}
