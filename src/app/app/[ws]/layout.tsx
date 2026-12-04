import { pageContext, myWorkspaces } from "@/server/pages/context";
import { withSystem, withUser } from "@/server/db/context";
import { myPendingInvitations } from "@/server/services/workspace";
import { getRunning } from "@/server/services/time";
import { listNotifications } from "@/server/services/notifications";
import { toRunningDTO } from "@/server/pages/dto";
import { AppShell } from "@/components/app/shell";
import { serverNow } from "@/server/clock";
import { isEmailConfigured } from "@/server/email";
import { cookies } from "next/headers";
import { canSeeInvoices } from "@/server/services/invoices";
import { enforceTimerPolicy } from "@/server/services/alerts";

export default async function WorkspaceLayout({ children, params }: LayoutProps<"/app/[ws]">) {
  const { ws } = await params;
  const { user, ctx } = await pageContext(ws);
  const verified = user.emailVerified || !isEmailConfigured();
  const [workspaces, invites, data] = await Promise.all([
    myWorkspaces(user.id),
    verified ? withSystem((tx) => myPendingInvitations(tx, user.email)) : Promise.resolve([]),
    withUser(user.id, async (tx) => ({
      // Nudge or stop a timer left running too long, before showing it.
      policy: await enforceTimerPolicy(tx, user.id),
      running: await getRunning(tx, user.id),
      notifications: await listNotifications(tx, user.id, ctx.workspace.id),
    })),
  ]);
  const navCollapsed = (await cookies()).get("hp_nav")?.value === "collapsed";
  return (
    <AppShell
      navCollapsed={navCollapsed}
      invoicesVisible={canSeeInvoices(ctx)}
      slug={ws}
      workspaceName={ctx.workspace.name}
      role={ctx.role}
      user={{ id: user.id, name: user.name, email: user.email, emailVerified: verified, avatarVersion: user.avatarVersion }}
      workspaces={workspaces}
      running={toRunningDTO(data.running)}
      serverNow={serverNow()}
      notifications={data.notifications.map((n) => ({
        id: n.id,
        title: n.title,
        href: n.href,
        readAt: n.read_at ? new Date(n.read_at).toISOString() : null,
        createdAt: new Date(n.created_at).toISOString(),
      }))}
      capturesEnabled={ctx.workspace.screenshots_enabled}
      pendingInvite={invites[0] ? { workspace: invites[0].workspace_name, more: invites.length - 1 } : null}
    >
      {children}
    </AppShell>
  );
}
