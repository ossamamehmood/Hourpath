import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, asUser, rid } from "./helpers";
import { withSystem } from "@/server/db/context";
import { saveClient, saveProject } from "@/server/services/workspace";
import { createManualEntry } from "@/server/services/time";
import { createShareLink, openPublicReport, readSharedScreenshot, revokeShareLink, updateShareLinkVisibility } from "@/server/services/share";
import { seal } from "@/server/vault";

beforeAll(async () => {
  await setupDb();
});

const v = { ipHash: "x", userAgent: "test" };
// Two finished hours yesterday, on slot boundaries.
const y = new Date();
y.setUTCDate(y.getUTCDate() - 1);
const at = (h: number, m = 0) => new Date(Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate(), h, m));

async function setup() {
  const owner = await makeUser("Owner");
  const slug = await makeWorkspace(owner.id);
  const acme = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Acme" }));
  const other = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Other Co" }));
  const project = (name: string, clientId: string) =>
    asUser(owner.id, slug, (tx, ctx) =>
      saveProject(tx, ctx, { name, clientId, color: "signal", billable: true, rateCents: 5000, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" }),
    );
  const pAcme = await project("Acme site", acme);
  const pOther = await project("Other app", other);
  const eAcme = await asUser(owner.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: pAcme, startedAt: at(9), endedAt: at(10), clientRequestId: rid(), description: "acme" }));
  const eOther = await asUser(owner.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: pOther, startedAt: at(11), endedAt: at(12), clientRequestId: rid(), description: "other" }));
  const ws = await withSystem(async (tx) => (await tx.one<{ id: string }>(`SELECT id FROM workspaces WHERE slug = $1`, [slug]))!.id);

  // One screenshot, one activity slot and one app row inside each entry.
  const shot = async (entryId: string, when: Date, label: string) => {
    const id = crypto.randomUUID();
    await withSystem((tx) =>
      tx.q(
        `INSERT INTO screenshots (id, workspace_id, user_id, time_entry_id, captured_at, slot_start, mime, width, height, bytes, data)
         VALUES ($1,$2,$3,$4,$5,$6,'image/webp',100,60,$7,$8)`,
        [id, ws, owner.id, entryId, when, when, label.length, seal(Buffer.from(label), `${ws}:${id}`)],
      ),
    );
    return id;
  };
  const acmeShot = await shot(eAcme.id, at(9, 20), "acme-pixels");
  const otherShot = await shot(eOther.id, at(11, 20), "other-pixels");
  await withSystem(async (tx) => {
    await tx.q(`INSERT INTO activity_slots (workspace_id, user_id, slot_start, source, activity_pct) VALUES ($1,$2,$3,'desktop',80),($1,$2,$4,'desktop',10)`, [ws, owner.id, at(9, 20), at(11, 20)]);
    await tx.q(`INSERT INTO app_usage (workspace_id, user_id, slot_start, app_name, seconds) VALUES ($1,$2,$3,'Figma',600),($1,$2,$4,'Secret App',600)`, [ws, owner.id, at(9, 20), at(11, 20)]);
  });
  const day = at(0).toISOString().slice(0, 10);
  const link = (extras: { showScreenshots?: boolean; showActivity?: boolean; showApps?: boolean }, password?: string) =>
    asUser(owner.id, slug, (tx, ctx) =>
      createShareLink(tx, ctx, { title: "Acme", clientId: acme, dateFrom: day, dateTo: day, showMembers: true, showDescriptions: true, showAmounts: false, password, ...extras }),
    );
  return { owner, slug, acmeShot, otherShot, link };
}

describe("client links with screenshots, activity and apps", () => {
  it("shows nothing extra unless switched on", async () => {
    const s = await setup();
    const { token } = await s.link({});
    const r = await withSystem((tx) => openPublicReport(tx, token, v));
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.report.screenshots).toEqual([]);
    expect(r.report.apps).toEqual([]);
    expect(r.report.activityPct).toBeNull();
    expect(await withSystem((tx) => readSharedScreenshot(tx, token, false, s.acmeShot, "full"))).toBeNull();
  });

  it("shows only the link's own client: screenshots, activity and apps", async () => {
    const s = await setup();
    const { token } = await s.link({ showScreenshots: true, showActivity: true, showApps: true });
    const r = await withSystem((tx) => openPublicReport(tx, token, v));
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.report.screenshots.map((x) => x.id)).toEqual([s.acmeShot]);
    expect(r.report.activityPct).toBe(80);
    expect(r.report.apps.map((a) => a.name)).toEqual(["Figma"]);
    expect(r.report.byMonth).toHaveLength(1);

    const own = await withSystem((tx) => readSharedScreenshot(tx, token, false, s.acmeShot, "full"));
    expect(own?.body.toString()).toBe("acme-pixels");
    // Another client's screenshot is never reachable through this link.
    expect(await withSystem((tx) => readSharedScreenshot(tx, token, false, s.otherShot, "full"))).toBeNull();
  });

  it("respects the password and revocation for screenshots too", async () => {
    const s = await setup();
    const { id, token } = await s.link({ showScreenshots: true }, "client-pass");
    expect(await withSystem((tx) => readSharedScreenshot(tx, token, false, s.acmeShot, "full"))).toBeNull();
    expect(await withSystem((tx) => readSharedScreenshot(tx, token, true, s.acmeShot, "full"))).toBeTruthy();
    await asUser(s.owner.id, s.slug, (tx, ctx) => revokeShareLink(tx, ctx, id));
    expect(await withSystem((tx) => readSharedScreenshot(tx, token, true, s.acmeShot, "full"))).toBeNull();
    expect(await withSystem((tx) => readSharedScreenshot(tx, "not-a-real-token-at-all-000", true, s.acmeShot, "full"))).toBeNull();
  });

  it("day view: the link's own 10-minute blocks with their screenshot, activity and app", async () => {
    const s = await setup();
    const { token } = await s.link({ showScreenshots: true, showActivity: true, showApps: true });
    const r = await withSystem((tx) => openPublicReport(tx, token, { ...v, day: null }));
    if (r.status !== "ok") throw new Error(r.status);
    const d = r.report.day!;
    expect(d.seconds).toBe(3600);
    // 9:00 to 10:00 is six blocks; nothing from Other Co's 11:00 hour.
    expect(d.slots).toHaveLength(6);
    expect(d.slots.every((x) => x.project === "Acme site")).toBe(true);
    const b = d.slots.find((x) => x.slotStart === at(9, 20).toISOString())!;
    expect(b.screenshots.map((x) => x.id)).toEqual([s.acmeShot]);
    expect(b.activityPct).toBe(80);
    expect(b.topApp).toBe("Figma");
    expect(d.activityPct).toBe(80);
    expect(d.apps.map((a) => a.name)).toEqual(["Figma"]);
    expect(d.screenshotCount).toBe(1);
    expect(d.entries.map((e) => e.description)).toEqual(["acme"]);
    // A day outside the link falls back to the last day with time.
    const r2 = await withSystem((tx) => openPublicReport(tx, token, { ...v, day: "2001-01-01" }));
    if (r2.status !== "ok") throw new Error(r2.status);
    expect(r2.report.day!.day).toBe(d.day);
  });

  it("day view hides screenshots, activity and apps when the link doesn't share them", async () => {
    const s = await setup();
    const { token } = await s.link({});
    const r = await withSystem((tx) => openPublicReport(tx, token, { ...v, day: null }));
    if (r.status !== "ok") throw new Error(r.status);
    const d = r.report.day!;
    expect(d.slots).toHaveLength(6);
    expect(d.slots.every((x) => x.screenshots.length === 0 && x.activityPct === null && x.topApp === null)).toBe(true);
    expect(d.apps).toEqual([]);
  });

  it("editing a link turns extras on without changing its address", async () => {
    const s = await setup();
    const { id, token } = await s.link({});
    await asUser(s.owner.id, s.slug, (tx, ctx) =>
      updateShareLinkVisibility(tx, ctx, id, { showMembers: true, showDescriptions: true, showAmounts: false, showScreenshots: true, showActivity: true, showApps: true }),
    );
    const r = await withSystem((tx) => openPublicReport(tx, token, { ...v, day: null }));
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.report.showScreenshots && r.report.showActivity && r.report.showApps).toBe(true);
    expect(await withSystem((tx) => readSharedScreenshot(tx, token, false, s.acmeShot, "thumb"))).not.toBeNull();
    // Revoked links can't be edited back to life.
    await asUser(s.owner.id, s.slug, (tx, ctx) => revokeShareLink(tx, ctx, id));
    await expect(
      asUser(s.owner.id, s.slug, (tx, ctx) =>
        updateShareLinkVisibility(tx, ctx, id, { showMembers: true, showDescriptions: true, showAmounts: false, showScreenshots: true, showActivity: true, showApps: true }),
      ),
    ).rejects.toThrow();
  });
});
