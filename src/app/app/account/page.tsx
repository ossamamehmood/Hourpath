import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { myWorkspaces } from "@/server/pages/context";
import { Logo } from "@/components/brand/logo";
import { Panel, PanelHeader } from "@/components/ui/misc";
import { AvatarUploader } from "@/components/app/avatar-uploader";
import { AccountForms } from "./account-forms";
import { DevicesPanel } from "./devices-panel";
import { listDevices } from "@/server/services/devices";
import { serverNow } from "@/server/clock";
import { withUser } from "@/server/db/context";
import { isEmailConfigured } from "@/server/email";
import { EmailPrefsForm } from "./email-prefs";
import { WorkspacesList } from "./workspaces-panel";
import { PendingInvites } from "@/components/app/pending-invites";
import { RestoreBackup } from "@/components/app/restore-backup";
import { withSystem } from "@/server/db/context";
import { myPendingInvitations } from "@/server/services/workspace";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireUser("/app/account");
  const [ws, devices, prefs] = await Promise.all([
    myWorkspaces(user.id),
    listDevices(user.id),
    withUser(user.id, (tx) => tx.one<{ email_notifications: boolean }>(`SELECT email_notifications FROM users WHERE id = $1`, [user.id])),
  ]);
  const verified = user.emailVerified || !isEmailConfigured();
  const invites = verified ? await withSystem((tx) => myPendingInvitations(tx, user.email)) : [];
  const now = serverNow();
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const ago = (d: Date | null) => {
    if (!d) return "never";
    const mins = Math.round((now - new Date(d).getTime()) / 60_000);
    if (mins < 2) return "just now";
    if (mins < 60) return rtf.format(-mins, "minute");
    if (mins < 48 * 60) return rtf.format(-Math.round(mins / 60), "hour");
    return rtf.format(-Math.round(mins / 1440), "day");
  };
  return (
    <div className="min-h-dvh bg-bg">
      <header className="flex items-center justify-between border-b border-line px-6 py-4">
        <Logo className="text-[14px]" />
        <Link href={ws.length ? `/app/${ws[0].slug}` : "/app"} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
          <ArrowLeft className="h-4 w-4" /> Back to HourPath
        </Link>
      </header>
      <main id="main" className="mx-auto grid max-w-2xl gap-6 px-6 py-10">
        <div>
          <p className="eyebrow">Account</p>
          <h1 className="mt-2 font-display text-[32px] font-semibold">Your account</h1>
          <p className="mt-1 text-sm text-muted">{user.email}</p>
        </div>
        <Panel id="workspaces">
          <PanelHeader
            title="Workspaces"
            description="Your role is set by whoever runs each workspace. If it looks wrong, ask them to change it on their Team page."
          />
          <div className="grid gap-4 px-5 pb-5">
            {invites.length > 0 && (
              <PendingInvites
                invites={invites.map((i) => ({ id: i.id, workspace: i.workspace_name, role: i.role, clientName: i.client_name, inviter: i.inviter_name }))}
              />
            )}
            <WorkspacesList workspaces={ws.map((w) => ({ slug: w.slug, name: w.name, role: w.role }))} />
            <Link href="/app/onboarding?new=1" className="text-sm font-medium underline underline-offset-4">Start another workspace</Link>
            <RestoreBackup />
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="Profile photo" description="Shown to people in your workspaces, next to your name and time." />
          <div className="px-5 pb-5">
            <AvatarUploader userId={user.id} name={user.name} version={user.avatarVersion} />
          </div>
        </Panel>
        <DevicesPanel
          devices={devices.map((d) => ({
            id: d.id,
            name: d.name,
            platform: d.platform,
            appVersion: d.app_version,
            lastSeen: ago(d.last_seen_at),
            created: new Date(d.created_at).toISOString(),
          }))}
        />
        <Panel>
          <PanelHeader title="Email" description="Notifications always appear under the bell in the app." />
          <div className="px-5 pb-5">
            <EmailPrefsForm on={prefs?.email_notifications ?? true} configured={isEmailConfigured()} />
          </div>
        </Panel>
        <AccountForms user={{ name: user.name, timezone: user.timezone, theme: user.theme }} />
        <Panel>
          <PanelHeader title="Your data" description="Export your time from Reports in any workspace (CSV or PDF). Workspace owners control workspace data; deleting your account removes your personal details and sessions." />
        </Panel>
      </main>
    </div>
  );
}
