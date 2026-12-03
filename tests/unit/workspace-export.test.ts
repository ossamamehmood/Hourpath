import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, addMember, asUser, rid, hoursAgo } from "./helpers";
import { saveClient, saveProject } from "@/server/services/workspace";
import { createManualEntry } from "@/server/services/time";
import { exportWorkspace } from "@/server/services/workspace-export";

beforeAll(async () => {
  await setupDb();
});

describe("workspace export", () => {
  it("exports everything for owners, without secrets, and nobody else can", async () => {
    const owner = await makeUser("Owner");
    const slug = await makeWorkspace(owner.id, "Export");
    const client = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Acme" }));
    const project = await asUser(owner.id, slug, (tx, ctx) =>
      saveProject(tx, ctx, { name: "Site", clientId: client, color: "signal", billable: true, rateCents: 9000, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" }),
    );
    await asUser(owner.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: project, startedAt: hoursAgo(5), endedAt: hoursAgo(4), clientRequestId: rid() }));
    const data = await asUser(owner.id, slug, (tx, ctx) => exportWorkspace(tx, ctx));
    expect(data.clients).toHaveLength(1);
    expect(data.projects).toHaveLength(1);
    expect(data.time_entries).toHaveLength(1);
    expect(data.members).toHaveLength(1);
    const text = JSON.stringify(data);
    expect(text).not.toMatch(/password_hash|token_hash|token_sealed|scrypt/);

    const member = await makeUser("Member");
    await addMember(slug, member.id, "manager");
    await expect(asUser(member.id, slug, (tx, ctx) => exportWorkspace(tx, ctx))).rejects.toThrow(/permission/);
  });
});
