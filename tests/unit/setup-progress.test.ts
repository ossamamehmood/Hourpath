import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, addMember, asUser, rid } from "./helpers";
import { saveClient, saveProject, setupProgress } from "@/server/services/workspace";
import { createManualEntry } from "@/server/services/time";

beforeAll(async () => {
  await setupDb();
});

const base = { color: "signal", billable: true, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" as const, rateCents: null };

describe("Get set up checklist", () => {
  it("ticks each step off from real data", async () => {
    const owner = await makeUser("Owner");
    const slug = await makeWorkspace(owner.id);
    const progress = () => asUser(owner.id, slug, (tx, ctx) => setupProgress(tx, ctx));
    expect(await progress()).toEqual({ clients: false, projects: false, tracked: false, team: false });

    const client = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Amerisal Foods" }));
    expect(await progress()).toMatchObject({ clients: true, projects: false });

    const project = await asUser(owner.id, slug, (tx, ctx) => saveProject(tx, ctx, { ...base, name: "Support", clientId: client }));
    const start = new Date(Date.now() - 2 * 3600_000);
    await asUser(owner.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: project, startedAt: start, endedAt: new Date(start.getTime() + 3600_000), clientRequestId: rid() }));
    expect(await progress()).toMatchObject({ projects: true, tracked: true, team: false });

    const teammate = await makeUser("Teammate");
    await addMember(slug, teammate.id, "member");
    expect(await progress()).toEqual({ clients: true, projects: true, tracked: true, team: true });
  });
});
