import { requirePermission } from "@/server/pages/context";
import { can } from "@/lib/roles";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { CaptureForm, DeleteWorkspaceForm, GeneralForm, InvoiceSettingsForm, PortalForm, TimerPolicyForm } from "./settings-forms";
import { isVaultConfigured } from "@/server/vault";
import { isEmailConfigured } from "@/server/email";
import { SAMPLE_TITLES } from "@/server/email-templates";

const EMAIL_LABEL: Record<string, string> = {
  client_approved: "Client approved a week",
  client_changes_requested: "Client asked for changes",
  slot_comment: "Comment on a slot",
  slot_removal_requested: "Request to remove a slot",
  slot_removal_removed: "Slot removed on request",
  slot_removal_kept: "Slot kept, with a reply",
  invoice_sent: "Invoice issued (to the client)",
  timesheet_submitted: "Timesheet submitted",
  timesheet_approved: "Timesheet approved",
  timesheet_rejected: "Timesheet sent back",
  budget_warning: "Project at 80% of budget",
  budget_over: "Project over budget",
  timer_long: "Timer running 10 hours",
  timer_autostopped: "Timer stopped at the limit",
  weekly_digest: "Weekly digest for clients",
  timesheet_reminder: "Friday timesheet reminder",
};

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
    invoicePrefix: w.invoice_prefix,
    invoiceNext: w.invoice_next_number,
    invoiceDetails: w.invoice_details ?? "",
    invoiceFooter: w.invoice_footer ?? "",
    invoiceTax: w.invoice_tax_bp / 100,
    invoiceTerms: w.invoice_terms_days,
    autostop: w.timer_autostop_hours,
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
        <PanelHeader title="Invoices" description="What every invoice says about you, and how they're numbered." />
        <div className="px-5 pb-5">
          <InvoiceSettingsForm slug={ws} w={values} />
        </div>
      </Panel>
      <Panel>
        <PanelHeader title="Long-running timers" description="Timers forgotten overnight are the most common wrong number in a report." />
        <div className="px-5 pb-5">
          <TimerPolicyForm slug={ws} w={values} />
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
      <Panel>
        <PanelHeader
          title="Email"
          description={
            isEmailConfigured()
              ? "Email is on. Every notification below is also emailed, unless the person turned copies off in Account settings."
              : "Email isn't set up yet, so these show only in the app. Add a Resend API key to switch them all on; nothing else changes."
          }
        />
        <div className="grid gap-4 px-5 pb-5">
          {!isEmailConfigured() && (
            <ol className="grid gap-1.5 rounded-2xl border border-line bg-sunken p-4 text-[13px] text-muted">
              <li>1. In Vercel, open the project, then Integrations, and add Resend (free plan).</li>
              <li>2. It adds RESEND_API_KEY for you. Redeploy once.</li>
              <li>3. Without your own domain, Resend only delivers to your own address: good for testing.</li>
              <li>4. With a domain, verify it in Resend and set EMAIL_FROM, for example &quot;HourPath &lt;hello@yourdomain.com&gt;&quot;.</li>
            </ol>
          )}
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {Object.keys(SAMPLE_TITLES).map((k) => (
              <li key={k}>
                <a
                  href={`/api/w/${ws}/email-preview/${k}`}
                  target="_blank"
                  rel="noopener"
                  className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-[13.5px] transition hover:border-[var(--signal-500)] hover:bg-[color-mix(in_oklab,var(--signal-500)_7%,var(--bg-raised))]"
                >
                  <span className="truncate">{EMAIL_LABEL[k] ?? k}</span>
                  <span className="shrink-0 text-xs text-muted">Preview</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </Panel>
      <Panel>
        <PanelHeader
          title="Your data"
          description="Download everything in this workspace as one JSON file: clients, projects, tasks, people, time, approvals, comments and invoices. Passwords, link tokens and screenshot images are left out."
          action={
            <a
              href={`/api/w/${ws}/export/workspace`}
              className="inline-flex h-9 items-center rounded-[10px] border border-line-strong bg-raised px-3.5 text-[13px] font-medium shadow-1 transition hover:border-[var(--signal-500)]"
            >
              Download everything
            </a>
          }
        />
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
