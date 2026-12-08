import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, addMember, asUser, rid, hoursAgo } from "./helpers";
import { withSystem, withUser } from "@/server/db/context";
import { deleteWorkspace, loadCtx, saveClient, saveProject } from "@/server/services/workspace";
import { createManualEntry } from "@/server/services/time";
import { createInvoice, issueInvoice } from "@/server/services/invoices";
import { backupWorkspace, restoreWorkspace } from "@/server/services/workspace-backup";
import { openBackup, sealBackup } from "@/server/backup";

beforeAll(async () => {
  await setupDb();
});

const verified = (u: { id: string; email: string }) => ({ ...u, emailVerified: true });

describe("encrypted backups", () => {
  it("can't be read without the server key, and refuses edited files", () => {
    const { bytes } = sealBackup({ secret: "client list" }, "Acme");
    expect(bytes.subarray(0, 4).toString()).toBe("HPBK");
    expect(bytes.toString("latin1")).not.toContain("client list");
    expect(openBackup(bytes).data).toEqual({ secret: "client list" });

    const flipped = Buffer.from(bytes);
    flipped[flipped.length - 3] ^= 1;
    expect(() => openBackup(flipped)).toThrow(/changed after it was downloaded/);
    // Renaming the workspace in the readable header breaks the seal too.
    const renamed = Buffer.from(bytes.toString("latin1").replace("Acme", "Acmf"), "latin1");
    expect(() => openBackup(renamed)).toThrow(/changed after it was downloaded/);
    expect(() => openBackup(Buffer.from("not a backup at all, just text"))).toThrow(/isn't a HourPath backup/);

    const prev = process.env.BACKUP_ENCRYPTION_KEY;
    process.env.BACKUP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
    try {
      expect(() => openBackup(bytes)).toThrow(/different HourPath server/);
    } finally {
      if (prev === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
      else process.env.BACKUP_ENCRYPTION_KEY = prev;
    }
  });

  it("restores a deleted workspace for its owner, with people, time and invoices", async () => {
    const owner = await makeUser("Owner");
    const colleague = await makeUser("Colleague");
    const viewer = await makeUser("Viewer");
    const slug = await makeWorkspace(owner.id, "Backed Up");
    const client = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Acme" }));
    const project = await asUser(owner.id, slug, (tx, ctx) =>
      saveProject(tx, ctx, { name: "Site", clientId: client, color: "signal", billable: true, rateCents: 9000, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" }),
    );
    await addMember(slug, colleague.id, "member");
    await addMember(slug, viewer.id, "client_viewer", client);
    await asUser(owner.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: project, startedAt: hoursAgo(30), endedAt: hoursAgo(28), clientRequestId: rid() }));
    await asUser(colleague.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: project, startedAt: hoursAgo(27), endedAt: hoursAgo(26), clientRequestId: rid() }));
    const inv = await asUser(owner.id, slug, (tx, ctx) => createInvoice(tx, ctx, { clientId: client, from: "2000-01-01", to: "2100-01-01" }));
    await asUser(owner.id, slug, (tx, ctx) => issueInvoice(tx, ctx, inv));

    const { bytes } = await asUser(owner.id, slug, (tx, ctx) => backupWorkspace(tx, ctx));
    // Members can't make backups.
    await expect(asUser(colleague.id, slug, (tx, ctx) => backupWorkspace(tx, ctx))).rejects.toThrow(/permission/);
    // While the workspace exists there's nothing to restore.
    await expect(withSystem((tx) => restoreWorkspace(tx, verified(owner), bytes))).rejects.toThrow(/still exists/);

    await asUser(owner.id, slug, (tx, ctx) => deleteWorkspace(tx, ctx, "Backed Up"));
    // Only an owner or admin from the backup, with a confirmed email.
    await expect(withSystem((tx) => restoreWorkspace(tx, verified(colleague), bytes))).rejects.toThrow(/Only an owner or admin/);
    await expect(withSystem((tx) => restoreWorkspace(tx, { ...owner, emailVerified: false }, bytes))).rejects.toThrow(/Confirm your email/);

    const res = await withSystem((tx) => restoreWorkspace(tx, verified(owner), bytes));
    expect(res).toMatchObject({ slug, name: "Backed Up", entries: 2, skipped: 0, people: 2 });

    const ctx = await withUser(owner.id, (tx) => loadCtx(tx, owner.id, res.slug));
    expect(ctx).toMatchObject({ role: "owner" });
    // Others come back with their role but no access until the owner restores it.
    expect(await withUser(colleague.id, (tx) => loadCtx(tx, colleague.id, res.slug))).toBeNull();
    const rows = await withSystem(async (tx) => ({
      members: await tx.q<{ role: string; status: string }>(`SELECT role, status FROM memberships WHERE workspace_id = $1 ORDER BY role`, [ctx!.workspace.id]),
      entries: await tx.q<{ user_id: string; invoice_id: string | null }>(`SELECT user_id, invoice_id FROM time_entries WHERE workspace_id = $1`, [ctx!.workspace.id]),
      invoices: await tx.q<{ number: string; status: string }>(`SELECT number, status FROM invoices WHERE workspace_id = $1`, [ctx!.workspace.id]),
    }));
    expect(rows.members.map((m) => `${m.role}:${m.status}`).sort()).toEqual(["client_viewer:deactivated", "member:deactivated", "owner:active"]);
    expect(rows.entries.map((e) => e.user_id).sort()).toEqual([owner.id, colleague.id].sort());
    expect(rows.entries.every((e) => e.invoice_id)).toBe(true);
    expect(rows.invoices).toEqual([expect.objectContaining({ status: "sent" })]);

    // Restoring the same file again while the copy exists is fine (it's a new
    // workspace), but nobody's time is counted twice.
    const again = await withSystem((tx) => restoreWorkspace(tx, verified(owner), bytes));
    expect(again.slug).not.toBe(res.slug);
    expect(again).toMatchObject({ entries: 0, skipped: 2 });
  });

  it("keeps people without an account as former members", async () => {
    const owner = await makeUser("Owner");
    const gone = await makeUser("Gone Person");
    const slug = await makeWorkspace(owner.id, "Formers");
    await addMember(slug, gone.id, "member");
    await asUser(gone.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: null, startedAt: hoursAgo(50), endedAt: hoursAgo(49), clientRequestId: rid() }));
    const { bytes } = await asUser(owner.id, slug, (tx, ctx) => backupWorkspace(tx, ctx));
    await asUser(owner.id, slug, (tx, ctx) => deleteWorkspace(tx, ctx, "Formers"));
    // That person's account is gone too.
    await withSystem((tx) => tx.q(`UPDATE users SET deleted_at = now(), email = 'deleted-' || id || '@deleted.invalid' WHERE id = $1`, [gone.id]));

    const res = await withSystem((tx) => restoreWorkspace(tx, verified(owner), bytes));
    expect(res.entries).toBe(1);
    const who = await withSystem((tx) =>
      tx.one<{ name: string; email: string; deleted_at: Date | null }>(
        `SELECT u.name, u.email, u.deleted_at FROM time_entries t JOIN users u ON u.id = t.user_id JOIN workspaces w ON w.id = t.workspace_id WHERE w.slug = $1`,
        [res.slug],
      ),
    );
    expect(who).toMatchObject({ name: "Gone Person" });
    expect(who!.email).toMatch(/@restored\.invalid$/);
    expect(who!.deleted_at).not.toBeNull();
  });
});
