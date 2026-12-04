import { redirect } from "next/navigation";
import { Check, Minus } from "lucide-react";
import { pageQuery } from "@/server/pages/context";
import { listClients, listInvitations, listMembers } from "@/server/services/workspace";
import { assignableRoles, can, PERMISSION_MATRIX, ROLE_LABEL, ROLES, type Permission } from "@/lib/roles";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/misc";
import { InviteButton, MembersTable } from "./team-client";

export const metadata = { title: "Team" };

const PERMISSION_LABEL: Partial<Record<Permission, string>> = {
  "time.track": "Track time",
  "time.view_all": "See everyone's time",
  "time.edit_all": "Edit others' time",
  "timesheets.approve": "Approve timesheets",
  "projects.manage": "Manage projects & budgets",
  "clients.manage": "Manage clients",
  "rates.view": "See rates & amounts",
  "share.manage": "Create client links",
  "members.manage": "Invite & manage people",
  "workspace.manage": "Workspace settings",
};

export default async function TeamPage({ params }: PageProps<"/app/[ws]/team">) {
  const { ws } = await params;
  const data = await pageQuery(ws, async (tx, ctx, user) => ({
    ctx,
    user,
    members: await listMembers(tx, ctx),
    invites: can(ctx.role, "members.manage") ? await listInvitations(tx, ctx) : [],
    clients: can(ctx.role, "members.manage") ? await listClients(tx, ctx) : [],
  }));
  const { ctx } = data;
  if (ctx.role === "client_viewer") redirect(`/app/${ws}`);
  const manage = can(ctx.role, "members.manage");
  const roles = assignableRoles(ctx.role);
  const active = data.members.filter((m) => m.status === "active").length;
  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Team"
        title="People"
        description={`${active} ${active === 1 ? "person" : "people"} with access. Roles decide what each person can see and change.`}
        actions={manage && <InviteButton slug={ws} roles={roles} clients={data.clients.map((c) => ({ id: c.id, name: c.name }))} />}
      />
      <Panel className="overflow-hidden">
        <MembersTable
          slug={ws}
          currentUserId={data.user.id}
          isOwner={ctx.role === "owner"}
          canManage={manage}
          showRates={can(ctx.role, "rates.view")}
          currency={ctx.workspace.currency}
          roles={roles}
          clients={data.clients.map((c) => ({ id: c.id, name: c.name }))}
          members={data.members.map((m) => ({
            membershipId: m.membership_id,
            userId: m.user_id,
            name: m.name,
            avatarVersion: m.avatar_updated_at ? new Date(m.avatar_updated_at).getTime() : null,
            email: m.email,
            role: m.role,
            status: m.status,
            rateCents: m.rate_cents,
            clientId: m.client_id,
            clientName: m.client_name,
            joinedAt: new Date(m.joined_at).toISOString(),
          }))}
          invites={data.invites.map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: new Date(i.expires_at).toISOString(), clientName: i.client_name }))}
        />
      </Panel>
      {manage && (
        <Panel>
          <PanelHeader title="How people join" description="Nobody picks their own role. You decide it when you invite them, and you can change it any time." />
          <ul className="grid gap-3 px-5 pb-5 text-sm sm:grid-cols-3">
            {[
              ["Invite by email", "Choose the role, and for a client viewer the client. They get an email and can sign up or sign in with that address."],
              ["They join", "The link works for 7 days. If they signed up on their own, the invitation also waits for them inside HourPath. Resend gives them a fresh link."],
              ["Fix it later", "Wrong role? Use the menu next to their name to change it, remove access, or make someone else the owner."],
            ].map(([t, d]) => (
              <li key={t} className="rounded-2xl border border-line bg-sunken p-4">
                <p className="font-medium">{t}</p>
                <p className="mt-1 text-muted">{d}</p>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel>
        <PanelHeader title="What each role can do" description="Permissions are enforced on the server and in the database, not just hidden in the interface." />
        <div className="overflow-x-auto px-2 pb-4">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr>
                <th className="px-3 py-2 text-left text-xs font-medium text-subtle" />
                {ROLES.map((r) => (
                  <th key={r} className="px-2 py-2 text-center text-xs font-medium text-subtle">{ROLE_LABEL[r]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(PERMISSION_LABEL) as Permission[]).map((p) => (
                <tr key={p} className="border-t border-line">
                  <td className="px-3 py-2 text-muted">{PERMISSION_LABEL[p]}</td>
                  {ROLES.map((r) => (
                    <td key={r} className="px-2 py-2 text-center">
                      {PERMISSION_MATRIX[p].includes(r) ? <Check className="mx-auto h-4 w-4 text-accent-text" aria-label="Yes" /> : <Minus className="mx-auto h-4 w-4 text-line-strong" aria-label="No" />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-3 pt-3 text-xs text-subtle">Client viewers see their client&apos;s hours, slots and bills, approve weeks and comment on slots. They can&apos;t track or edit time.</p>
        </div>
      </Panel>
    </div>
  );
}
