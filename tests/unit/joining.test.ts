import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, addMember, asUser } from "./helpers";
import { withSystem, withUser } from "@/server/db/context";
import {
  acceptInvitationById,
  createInvitation,
  leaveWorkspace,
  listMembers,
  loadCtx,
  myPendingInvitations,
  saveClient,
  transferOwnership,
  updateMember,
} from "@/server/services/workspace";
import { TEMPLATES, SAMPLE_TITLES, invitationEmail } from "@/server/email-templates";

beforeAll(async () => {
  await setupDb();
});

const kinds = (userId: string) =>
  withSystem((tx) => tx.q<{ kind: string; title: string }>(`SELECT kind, title FROM notifications WHERE user_id = $1 ORDER BY created_at`, [userId]));

describe("joining a workspace", () => {
  it("shows invitations to people who signed up on their own, and lets them join once their email is confirmed", async () => {
    const owner = await makeUser("Owner");
    const client = await makeUser("Elena");
    const stranger = await makeUser("Stranger");
    const slug = await makeWorkspace(owner.id, "Northwind");
    const clientId = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Harbor & Pine" }));
    await asUser(owner.id, slug, (tx, ctx) => createInvitation(tx, ctx, { email: client.email, role: "client_viewer", clientId }));

    const pending = await withSystem((tx) => myPendingInvitations(tx, client.email));
    expect(pending).toEqual([expect.objectContaining({ workspace_name: "Northwind", role: "client_viewer", client_name: "Harbor & Pine", inviter_name: "Owner" })]);
    expect(await withSystem((tx) => myPendingInvitations(tx, stranger.email))).toEqual([]);

    // Not confirmed yet, or someone else's invite: no.
    await expect(withSystem((tx) => acceptInvitationById(tx, pending[0].id, { id: client.id, email: client.email, emailVerified: false }))).rejects.toThrow(/Confirm your email/);
    await expect(withSystem((tx) => acceptInvitationById(tx, pending[0].id, { id: stranger.id, email: stranger.email, emailVerified: true }))).rejects.toThrow(/no longer valid/);

    const res = await withSystem((tx) => acceptInvitationById(tx, pending[0].id, { id: client.id, email: client.email, emailVerified: true }));
    expect(res.slug).toBe(slug);
    const ctx = await withUser(client.id, (tx) => loadCtx(tx, client.id, slug));
    expect(ctx).toMatchObject({ role: "client_viewer", clientId });
    expect(await withSystem((tx) => myPendingInvitations(tx, client.email))).toEqual([]);
    expect((await kinds(owner.id)).at(-1)).toMatchObject({ kind: "member_joined", title: `${client.email} joined Northwind as client viewer` });
  });

  it("lets members leave, keeps owners in, and lets an admin invite them back", async () => {
    const owner = await makeUser("Owner");
    const sam = await makeUser("Sam");
    const slug = await makeWorkspace(owner.id, "Leavers");
    await addMember(slug, sam.id, "freelancer");

    await expect(asUser(owner.id, slug, (tx, ctx) => leaveWorkspace(tx, ctx))).rejects.toThrow(/Owners can't leave/);
    await asUser(sam.id, slug, (tx, ctx) => leaveWorkspace(tx, ctx));
    expect(await withUser(sam.id, (tx) => loadCtx(tx, sam.id, slug))).toBeNull();
    expect((await kinds(owner.id)).at(-1)).toMatchObject({ kind: "member_left", title: "Sam left Leavers" });

    // Invited back with a different role.
    await asUser(owner.id, slug, (tx, ctx) => createInvitation(tx, ctx, { email: sam.email, role: "member" }));
    const [inv] = await withSystem((tx) => myPendingInvitations(tx, sam.email));
    await withSystem((tx) => acceptInvitationById(tx, inv.id, { id: sam.id, email: sam.email, emailVerified: true }));
    expect(await withUser(sam.id, (tx) => loadCtx(tx, sam.id, slug))).toMatchObject({ role: "member" });
  });

  it("tells people when their role changes, and lets the owner hand the workspace over", async () => {
    const owner = await makeUser("Owner");
    const ana = await makeUser("Ana");
    const viewer = await makeUser("Viewer");
    const slug = await makeWorkspace(owner.id, "Handover");
    const clientId = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Acme" }));
    await addMember(slug, ana.id, "member");
    await addMember(slug, viewer.id, "client_viewer", clientId);
    const members = await asUser(owner.id, slug, (tx, ctx) => listMembers(tx, ctx));
    const anaM = members.find((m) => m.user_id === ana.id)!;
    const viewerM = members.find((m) => m.user_id === viewer.id)!;

    await asUser(owner.id, slug, (tx, ctx) => updateMember(tx, ctx, anaM.membership_id, { role: "manager" }));
    expect((await kinds(ana.id)).at(-1)).toMatchObject({ kind: "role_changed", title: "Your role in Handover is now project manager" });

    await expect(asUser(ana.id, slug, (tx, ctx) => transferOwnership(tx, ctx, anaM.membership_id))).rejects.toThrow(/Only the owner/);
    await expect(asUser(owner.id, slug, (tx, ctx) => transferOwnership(tx, ctx, viewerM.membership_id))).rejects.toThrow(/Client viewers/);

    await asUser(owner.id, slug, (tx, ctx) => transferOwnership(tx, ctx, anaM.membership_id));
    expect(await withUser(ana.id, (tx) => loadCtx(tx, ana.id, slug))).toMatchObject({ role: "owner" });
    const before = await withUser(owner.id, (tx) => loadCtx(tx, owner.id, slug));
    expect(before).toMatchObject({ role: "admin" });
    expect(before!.workspace.owner_id).toBe(ana.id);
    expect((await kinds(ana.id)).at(-1)).toMatchObject({ kind: "ownership_transferred" });
    // The old owner can leave now.
    await asUser(owner.id, slug, (tx, ctx) => leaveWorkspace(tx, ctx));
  });

  it("emails explain the role, and every new notification kind has a template", () => {
    for (const k of ["member_joined", "member_left", "role_changed", "ownership_transferred", "task_assigned"]) {
      expect(TEMPLATES[k]).toBeTruthy();
      expect(SAMPLE_TITLES[k]).toBeTruthy();
    }
    const mail = invitationEmail({ to: "e@x.test", inviter: "Ossama", workspace: "Northwind", role: "freelancer", link: "https://e.test/invite/x" });
    expect(mail.subject).toBe("Ossama invited you to Northwind on HourPath");
    expect(mail.body).toContain("Tracks time only on projects they're assigned to");
    expect(mail.body).toContain("Sign up or sign in with e@x.test");
  });
});
