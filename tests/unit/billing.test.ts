import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, asUser, rid } from "./helpers";
import { withSystem } from "@/server/db/context";
import { listProjects, saveClient, saveProject, updateWorkspace } from "@/server/services/workspace";
import { createManualEntry } from "@/server/services/time";
import { reportEntries, reportSummary } from "@/server/services/reports";
import { createShareLink, isAutomatedVisitor, listShareLinks, openPublicReport } from "@/server/services/share";

beforeAll(async () => {
  await setupDb();
});

const y = new Date();
y.setUTCDate(y.getUTCDate() - 1);
const at = (h: number) => new Date(Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate(), h));
const day = at(0).toISOString().slice(0, 10);
const range = { from: day, to: day };

const base = { color: "signal", billable: true, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" as const };

async function setup() {
  const owner = await makeUser("Owner");
  const slug = await makeWorkspace(owner.id);
  // The workspace default rate is $5.42/h, like the amount Ossama saw.
  await asUser(owner.id, slug, (tx, ctx) => updateWorkspace(tx, ctx, { defaultRateCents: 542 }));
  const client = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Amerisal Foods" }));
  const hourly = await asUser(owner.id, slug, (tx, ctx) => saveProject(tx, ctx, { ...base, name: "Support", clientId: client, rateCents: null }));
  const fixed = await asUser(owner.id, slug, (tx, ctx) =>
    saveProject(tx, ctx, { ...base, name: "Website", clientId: client, rateCents: null, billingType: "fixed", fixedPriceCents: 250000 }),
  );
  // Two hours on each.
  for (const projectId of [hourly, fixed]) {
    await asUser(owner.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId, startedAt: at(projectId === hourly ? 9 : 12), endedAt: at(projectId === hourly ? 11 : 14), clientRequestId: rid() }));
  }
  return { owner, slug, client, hourly, fixed };
}

describe("project billing", () => {
  it("fixed-price projects count once at their price; hourly ones by time x rate", async () => {
    const s = await setup();
    const byProject = await asUser(s.owner.id, s.slug, (tx, ctx) => reportSummary(tx, ctx, range, "project"));
    const amount = (name: string) => byProject.rows.find((r) => r.label === name)!.amount_cents;
    expect(amount("Support")).toBeCloseTo(1084); // 2h x $5.42
    expect(amount("Website")).toBe(250000);
    expect(byProject.totals.amount_cents).toBeCloseTo(251084);
    expect(byProject.totals.fixed_cents).toBe(250000);

    // Grouped by day, the fixed price is still in the total, once.
    const byDay = await asUser(s.owner.id, s.slug, (tx, ctx) => reportSummary(tx, ctx, range, "day"));
    expect(byDay.totals.amount_cents).toBeCloseTo(251084);
    const byClient = await asUser(s.owner.id, s.slug, (tx, ctx) => reportSummary(tx, ctx, range, "client"));
    expect(byClient.rows[0].amount_cents).toBeCloseTo(251084);

    // Entries on a fixed-price project carry no hourly amount.
    const entries = await asUser(s.owner.id, s.slug, (tx, ctx) => reportEntries(tx, ctx, range));
    expect(entries.map((e) => Math.round(e.amount_cents))).toEqual([1084, 0]);

    const projects = await asUser(s.owner.id, s.slug, (tx, ctx) => listProjects(tx, ctx));
    expect(projects.find((p) => p.name === "Website")).toMatchObject({ billing_type: "fixed", billable_amount_cents: 250000 });
  });

  it("client links show the same amount", async () => {
    const s = await setup();
    const { token } = await asUser(s.owner.id, s.slug, (tx, ctx) =>
      createShareLink(tx, ctx, { title: "Amerisal", clientId: s.client, dateFrom: day, dateTo: day, showMembers: true, showDescriptions: true, showAmounts: true }),
    );
    const r = await withSystem((tx) => openPublicReport(tx, token, { ipHash: "a", userAgent: "t" }));
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.report.totals.amount_cents).toBeCloseTo(251084);
  });

  it("a new hourly rate can be applied to time already tracked (0 clears it)", async () => {
    const s = await setup();
    const save = (rateCents: number | null, applyRateToPast: boolean) =>
      asUser(s.owner.id, s.slug, (tx, ctx) => saveProject(tx, ctx, { ...base, id: s.hourly, name: "Support", clientId: s.client, rateCents, applyRateToPast }));
    const amount = async () => (await asUser(s.owner.id, s.slug, (tx, ctx) => reportSummary(tx, ctx, { ...range, projectIds: [s.hourly] }, "project"))).totals.amount_cents;

    await save(8500, false);
    expect(await amount()).toBeCloseTo(1084); // past time keeps its old rate
    await save(8500, true);
    expect(await amount()).toBeCloseTo(17000);
    await save(0, true);
    expect(await amount()).toBe(0);
    // Clearing the project rate falls back to the person's rate, then the workspace default.
    await save(null, true);
    expect(await amount()).toBeCloseTo(1084);
  });

  it("a fixed price is required, and switching back to hourly works", async () => {
    const s = await setup();
    await expect(
      asUser(s.owner.id, s.slug, (tx, ctx) => saveProject(tx, ctx, { ...base, id: s.fixed, name: "Website", clientId: s.client, rateCents: null, billingType: "fixed", fixedPriceCents: null })),
    ).rejects.toThrow(/fixed price/);
    await asUser(s.owner.id, s.slug, (tx, ctx) => saveProject(tx, ctx, { ...base, id: s.fixed, name: "Website", clientId: s.client, rateCents: 10000, billingType: "hourly", applyRateToPast: true }));
    const r = await asUser(s.owner.id, s.slug, (tx, ctx) => reportSummary(tx, ctx, { ...range, projectIds: [s.fixed] }, "project"));
    expect(r.totals.amount_cents).toBeCloseTo(20000);
    expect(r.totals.fixed_cents).toBe(0);
  });
});

describe("client link visitors", () => {
  it("counts unique visitors, not every page load", async () => {
    const s = await setup();
    const { token } = await asUser(s.owner.id, s.slug, (tx, ctx) =>
      createShareLink(tx, ctx, { title: "Amerisal", clientId: s.client, dateFrom: day, dateTo: day, showMembers: true, showDescriptions: true, showAmounts: false }),
    );
    for (let i = 0; i < 5; i++) await withSystem((tx) => openPublicReport(tx, token, { ipHash: "office", userAgent: "Chrome" }));
    await withSystem((tx) => openPublicReport(tx, token, { ipHash: "office", userAgent: "Safari on iPhone" }));
    await withSystem((tx) => openPublicReport(tx, token, { ipHash: "home", userAgent: "Chrome" }));
    const [link] = await asUser(s.owner.id, s.slug, (tx, ctx) => listShareLinks(tx, ctx));
    expect(link.views).toBe(3);
    expect(link.opens).toBe(7);
  });

  it("doesn't count link previews and crawlers as visitors, but still shows them the report", async () => {
    const s = await setup();
    const { token } = await asUser(s.owner.id, s.slug, (tx, ctx) =>
      createShareLink(tx, ctx, { title: "Preview check", clientId: s.client, dateFrom: day, dateTo: day, showMembers: true, showDescriptions: true, showAmounts: false }),
    );
    const bots = [
      "WhatsApp/2.24.1 A",
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "facebookexternalhit/1.1",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "TelegramBot (like TwitterBot)",
      "curl/8.5.0",
      "",
    ];
    for (const ua of bots) {
      const r = await withSystem((tx) => openPublicReport(tx, token, { ipHash: "x", userAgent: ua }));
      expect(r.status).toBe("ok");
    }
    const person = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
    await withSystem((tx) => openPublicReport(tx, token, { ipHash: "client", userAgent: person }));
    const [link] = await asUser(s.owner.id, s.slug, (tx, ctx) => listShareLinks(tx, ctx));
    expect(link.views).toBe(1);
    expect(isAutomatedVisitor(person)).toBe(false);
    expect(isAutomatedVisitor("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe(false);
  });
});
