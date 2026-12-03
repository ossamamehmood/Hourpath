import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, addMember, asUser, rid } from "./helpers";
import { withSystem } from "@/server/db/context";
import { saveClient, saveProject } from "@/server/services/workspace";
import { createManualEntry } from "@/server/services/time";
import { createShareLink, listShareLinks, openPublicReport, revealShareToken, revokeShareLink, updateShareLinkVisibility } from "@/server/services/share";

beforeAll(async () => {
  await setupDb();
});

const daysAgo = (d: number, h = 10) => {
  const t = new Date();
  t.setUTCDate(t.getUTCDate() - d);
  t.setUTCHours(h, 0, 0, 0);
  return t;
};
const iso = (d: Date) => d.toISOString().slice(0, 10);
const base = { color: "signal", billable: true, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" as const, rateCents: null };
const show = { showMembers: true, showDescriptions: true, showAmounts: false };

async function setup() {
  const owner = await makeUser("Owner");
  const slug = await makeWorkspace(owner.id);
  const client = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Amerisal Foods" }));
  const project = await asUser(owner.id, slug, (tx, ctx) => saveProject(tx, ctx, { ...base, name: "Support", clientId: client }));
  // An hour 400 days ago, one 30 days ago and one yesterday.
  for (const d of [400, 30, 1]) {
    await asUser(owner.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: project, startedAt: daysAgo(d, 9), endedAt: daysAgo(d, 10), clientRequestId: rid() }));
  }
  return { owner, slug, client, project };
}

describe("all-time client links", () => {
  it("cover every day with tracked time, up to today", async () => {
    const s = await setup();
    const ranged = await asUser(s.owner.id, s.slug, (tx, ctx) =>
      createShareLink(tx, ctx, { title: "Last 2 weeks", clientId: s.client, dateFrom: iso(daysAgo(14)), dateTo: iso(daysAgo(0)), ...show }),
    );
    const all = await asUser(s.owner.id, s.slug, (tx, ctx) => createShareLink(tx, ctx, { title: "Everything", clientId: s.client, dateFrom: "", dateTo: "", allTime: true, ...show }));

    const r1 = await withSystem((tx) => openPublicReport(tx, ranged.token, { ipHash: "a", userAgent: "Chrome" }));
    const r2 = await withSystem((tx) => openPublicReport(tx, all.token, { ipHash: "a", userAgent: "Chrome" }));
    if (r1.status !== "ok" || r2.status !== "ok") throw new Error("expected reports");
    expect(r1.report.totals.seconds).toBe(3600);
    expect(r2.report.totals.seconds).toBe(3 * 3600);
    expect(r2.report.allTime).toBe(true);
    expect(r2.report.dateFrom).toBe(iso(daysAgo(400)));
    expect(r2.report.entries).toHaveLength(3);

    // Time tracked after the link was made shows up too.
    await asUser(s.owner.id, s.slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: s.project, startedAt: daysAgo(0, 1), endedAt: daysAgo(0, 2), clientRequestId: rid() }));
    const r3 = await withSystem((tx) => openPublicReport(tx, all.token, { ipHash: "a", userAgent: "Chrome" }));
    if (r3.status !== "ok") throw new Error("expected report");
    expect(r3.report.totals.seconds).toBe(4 * 3600);

    const links = await asUser(s.owner.id, s.slug, (tx, ctx) => listShareLinks(tx, ctx));
    expect(links.find((l) => l.title === "Everything")).toMatchObject({ all_time: true, can_copy: true });
  });

  it("still need dates when not all time", async () => {
    const s = await setup();
    await expect(
      asUser(s.owner.id, s.slug, (tx, ctx) => createShareLink(tx, ctx, { title: "Bad", clientId: s.client, dateFrom: iso(daysAgo(1)), dateTo: iso(daysAgo(5)), ...show })),
    ).rejects.toThrow(/end date/);
  });
});

describe("copying a link again", () => {
  it("gives managers the same working link, encrypted at rest", async () => {
    const s = await setup();
    const made = await asUser(s.owner.id, s.slug, (tx, ctx) => createShareLink(tx, ctx, { title: "Copy me", clientId: s.client, dateFrom: "", dateTo: "", allTime: true, ...show }));
    const again = await asUser(s.owner.id, s.slug, (tx, ctx) => revealShareToken(tx, ctx, made.id));
    expect(again).toBe(made.token);
    // Stored encrypted, not as the token itself.
    const raw = await withSystem((tx) => tx.one<{ sealed: Buffer }>(`SELECT token_sealed AS sealed FROM share_links WHERE id = $1`, [made.id]));
    expect(Buffer.from(raw!.sealed).toString("utf8")).not.toContain(made.token);
  });

  it("refuses people who can't manage links, revoked links and old links", async () => {
    const s = await setup();
    const made = await asUser(s.owner.id, s.slug, (tx, ctx) => createShareLink(tx, ctx, { title: "Private", clientId: s.client, dateFrom: "", dateTo: "", allTime: true, ...show }));
    const member = await makeUser("Member");
    await addMember(s.slug, member.id, "member");
    await expect(asUser(member.id, s.slug, (tx, ctx) => revealShareToken(tx, ctx, made.id))).rejects.toThrow();

    // A link from before copying existed.
    await withSystem((tx) => tx.q(`UPDATE share_links SET token_sealed = NULL WHERE id = $1`, [made.id]));
    await expect(asUser(s.owner.id, s.slug, (tx, ctx) => revealShareToken(tx, ctx, made.id))).rejects.toThrow(/can't be shown again/);

    const other = await asUser(s.owner.id, s.slug, (tx, ctx) => createShareLink(tx, ctx, { title: "Gone", clientId: s.client, dateFrom: "", dateTo: "", allTime: true, ...show }));
    await asUser(s.owner.id, s.slug, (tx, ctx) => revokeShareLink(tx, ctx, other.id));
    await expect(asUser(s.owner.id, s.slug, (tx, ctx) => revealShareToken(tx, ctx, other.id))).rejects.toThrow(/revoked/);
  });
});

describe("extending a link", () => {
  it("revives an expired link with a new date, or removes the expiry", async () => {
    const s = await setup();
    const made = await asUser(s.owner.id, s.slug, (tx, ctx) =>
      createShareLink(tx, ctx, { title: "Short", clientId: s.client, dateFrom: "", dateTo: "", allTime: true, expiresInDays: 7, ...show }),
    );
    await withSystem((tx) => tx.q(`UPDATE share_links SET expires_at = now() - interval '1 day' WHERE id = $1`, [made.id]));
    const before = await withSystem((tx) => openPublicReport(tx, made.token, { ipHash: "a", userAgent: "Chrome" }));
    expect(before.status).toBe("expired");

    const vis = { showMembers: true, showDescriptions: true, showAmounts: false, showScreenshots: false, showActivity: false, showApps: false };
    await asUser(s.owner.id, s.slug, (tx, ctx) => updateShareLinkVisibility(tx, ctx, made.id, { ...vis, expiresInDays: 30 }));
    const after = await withSystem((tx) => openPublicReport(tx, made.token, { ipHash: "a", userAgent: "Chrome" }));
    expect(after.status).toBe("ok");

    // Leaving the expiry out keeps it.
    await asUser(s.owner.id, s.slug, (tx, ctx) => updateShareLinkVisibility(tx, ctx, made.id, vis));
    let [link] = (await asUser(s.owner.id, s.slug, (tx, ctx) => listShareLinks(tx, ctx))).filter((l) => l.id === made.id);
    expect(link.expires_at).not.toBeNull();
    await asUser(s.owner.id, s.slug, (tx, ctx) => updateShareLinkVisibility(tx, ctx, made.id, { ...vis, expiresInDays: null }));
    [link] = (await asUser(s.owner.id, s.slug, (tx, ctx) => listShareLinks(tx, ctx))).filter((l) => l.id === made.id);
    expect(link.expires_at).toBeNull();
  });
});
