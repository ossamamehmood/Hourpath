import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, addMember, asUser, rid } from "./helpers";
import { withSystem } from "@/server/db/context";
import { saveClient, saveProject, updateWorkspace } from "@/server/services/workspace";
import { createManualEntry } from "@/server/services/time";
import { listSlots } from "@/server/services/slots";
import { readScreenshot, storeScreenshot } from "@/server/services/screenshots";
import { clientPeople, clientWeek, decideClientWeek, portalOverview } from "@/server/services/client-portal";
import { addSlotComment, deleteSlotComment, listSlotComments, resolveRemovalRequest } from "@/server/services/slot-comments";
import { weekStartOf } from "@/lib/format";

beforeAll(async () => {
  await setupDb();
});

// The morning below starts on a whole hour 6 to 10 hours ago, so its captures
// are always inside the server's 24-hour upload window, and it never crosses
// midnight. at(9, 0) is that hour; at(10, 5) is an hour and 5 minutes later.
const morning = new Date(Math.floor((Date.now() - 6 * 3600_000) / 3600_000) * 3600_000);
if (morning.getUTCHours() > 20) morning.setUTCHours(morning.getUTCHours() - 4);
const at = (h: number, m = 0) => new Date(morning.getTime() + ((h - 9) * 60 + m) * 60_000);
const day = morning.toISOString().slice(0, 10);
const dayRange = { from: new Date(morning.getTime() - 9 * 3600_000), to: new Date(morning.getTime() + 15 * 3600_000) };
const base = { color: "signal", billable: true, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" as const };
const img = { bytes: Buffer.from("fake-webp-bytes-for-test"), mime: "image/webp" as const, width: 1920, height: 1080, source: "desktop" as const };

/**
 * One workspace, two clients. A member works for both on the same morning:
 *   09:00-09:30 Acme, 09:30-10:00 Bolt, 10:00-10:05 Acme, 10:05-10:10 Bolt.
 * Acme's viewer must only ever see Acme's minutes.
 */
async function setup() {
  const owner = await makeUser("Owner");
  const slug = await makeWorkspace(owner.id, "Portal");
  await asUser(owner.id, slug, (tx, ctx) => updateWorkspace(tx, ctx, { screenshotsEnabled: true, screenshotIntervalMin: 5 }));
  const acme = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Acme" }));
  const bolt = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Bolt" }));
  const pA = await asUser(owner.id, slug, (tx, ctx) => saveProject(tx, ctx, { ...base, name: "Acme site", clientId: acme, rateCents: 10000 }));
  const pB = await asUser(owner.id, slug, (tx, ctx) => saveProject(tx, ctx, { ...base, name: "Bolt app", clientId: bolt, rateCents: 10000 }));
  const member = await makeUser("Mina Worker");
  await addMember(slug, member.id, "member");
  const viewerA = await makeUser("Ada Acme");
  await addMember(slug, viewerA.id, "client_viewer", acme);
  const viewerB = await makeUser("Ben Bolt");
  await addMember(slug, viewerB.id, "client_viewer", bolt);
  const spans: [string, number, number, number, number][] = [
    [pA, 9, 0, 9, 30],
    [pB, 9, 30, 10, 0],
    [pA, 10, 0, 10, 5],
    [pB, 10, 5, 10, 10],
  ];
  for (const [projectId, h1, m1, h2, m2] of spans) {
    await asUser(member.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId, startedAt: at(h1, m1), endedAt: at(h2, m2), clientRequestId: rid() }));
  }
  const shotA = await asUser(member.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, { ...img, capturedAt: at(9, 15) }));
  const shotB = await asUser(member.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, { ...img, capturedAt: at(9, 45) }));
  return { owner, slug, acme, bolt, pA, pB, member, viewerA, viewerB, shotA: shotA.id, shotB: shotB.id };
}

describe("client portal scope", () => {
  it("shows a client only their projects, hours and bills", async () => {
    const s = await setup();
    const o = await asUser(s.viewerA.id, s.slug, (tx, ctx) => portalOverview(tx, ctx));
    expect(o.client.name).toBe("Acme");
    expect(o.projects.map((p) => p.name)).toEqual(["Acme site"]);
    expect(o.totals.allSeconds).toBe(35 * 60);
    expect(o.totals.billedCents).toBe(Math.round((35 / 60) * 10000));
    expect(o.people.map((p) => p.name)).toEqual(["Mina Worker"]);
    expect(o.recent.every((e) => e.project_name === "Acme site")).toBe(true);
    // Asking for another client is refused.
    await expect(asUser(s.viewerA.id, s.slug, (tx, ctx) => portalOverview(tx, ctx, { clientId: s.bolt }))).rejects.toThrow(/doesn't exist/);
    expect(await asUser(s.viewerA.id, s.slug, (tx, ctx) => clientPeople(tx, ctx))).toEqual([{ user_id: s.member.id, name: "Mina Worker" }]);
  });

  it("hides amounts when the workspace turns them off", async () => {
    const s = await setup();
    await asUser(s.owner.id, s.slug, (tx, ctx) => updateWorkspace(tx, ctx, { clientPortalAmounts: false }));
    const o = await asUser(s.viewerA.id, s.slug, (tx, ctx) => portalOverview(tx, ctx));
    expect(o.amounts).toBe(false);
    expect(o.totals.billedCents).toBe(0);
    expect(o.projects[0].amount_cents).toBe(0);
    const w = await asUser(s.viewerA.id, s.slug, (tx, ctx) => clientWeek(tx, ctx, { weekStart: day }));
    expect(w.amountCents).toBe(0);
    expect(w.totalSeconds).toBe(35 * 60);
  });

  it("rebuilds slots from the client's time only, with only their screenshots", async () => {
    const s = await setup();
    const view = await asUser(s.viewerA.id, s.slug, (tx, ctx) => listSlots(tx, ctx, { userId: s.member.id, ...dayRange }));
    const hm = (h: number, m: number) => at(h, m).toISOString();
    expect(view.slots.map((x) => [x.slotStart, x.trackedSeconds])).toEqual([
      [hm(9, 0), 600],
      [hm(9, 10), 600],
      [hm(9, 20), 600],
      [hm(10, 0), 300],
    ]);
    expect(view.canDelete).toBe(false);
    const shots = view.slots.flatMap((x) => x.screenshots.map((sh) => sh.id));
    expect(shots).toEqual([s.shotA]);
    const file = await asUser(s.viewerA.id, s.slug, (tx, ctx) => readScreenshot(tx, ctx, s.shotA));
    expect(file.body.length).toBeGreaterThan(0);
    await expect(asUser(s.viewerA.id, s.slug, (tx, ctx) => readScreenshot(tx, ctx, s.shotB))).rejects.toThrow(/doesn't exist/);
    // Bolt's viewer sees the other half and nothing of Acme's.
    const viewB = await asUser(s.viewerB.id, s.slug, (tx, ctx) => listSlots(tx, ctx, { userId: s.member.id, ...dayRange }));
    expect(viewB.slots.map((x) => x.slotStart)).toEqual([at(9, 30), at(9, 40), at(9, 50), at(10, 0)].map((d) => d.toISOString()));
    await expect(asUser(s.viewerB.id, s.slug, (tx, ctx) => readScreenshot(tx, ctx, s.shotA))).rejects.toThrow(/doesn't exist/);
  });

  it("shares hours only when screenshots and activity are turned off", async () => {
    const s = await setup();
    await asUser(s.owner.id, s.slug, (tx, ctx) => updateWorkspace(tx, ctx, { clientPortalDetails: false }));
    const view = await asUser(s.viewerA.id, s.slug, (tx, ctx) => listSlots(tx, ctx, { userId: s.member.id, ...dayRange }));
    expect(view.slots).toHaveLength(4);
    expect(view.slots.every((x) => x.screenshots.length === 0)).toBe(true);
    await expect(asUser(s.viewerA.id, s.slug, (tx, ctx) => readScreenshot(tx, ctx, s.shotA))).rejects.toThrow(/doesn't exist/);
  });

  it("a member still can't read other people's slots", async () => {
    const s = await setup();
    const other = await makeUser("Other");
    await addMember(s.slug, other.id, "member");
    await expect(asUser(other.id, s.slug, (tx, ctx) => listSlots(tx, ctx, { userId: s.member.id, ...dayRange }))).rejects.toThrow(/permission/);
  });
});

describe("client sign-off", () => {
  it("approves a week, tells managers, and can be changed", async () => {
    const s = await setup();
    const week = weekStartOf(day, 1);
    const w = await asUser(s.viewerA.id, s.slug, (tx, ctx) => clientWeek(tx, ctx, { weekStart: week }));
    expect(w.rows.map((r) => [r.user_name, r.project_name, r.total])).toEqual([["Mina Worker", "Acme site", 35 * 60]]);
    expect(w.amountCents).toBe(Math.round((35 / 60) * 10000));
    expect(w.decision).toBeNull();

    await asUser(s.viewerA.id, s.slug, (tx, ctx) => decideClientWeek(tx, ctx, { weekStart: week, status: "approved" }));
    const after = await asUser(s.viewerA.id, s.slug, (tx, ctx) => clientWeek(tx, ctx, { weekStart: week }));
    expect(after.decision?.status).toBe("approved");
    const notes = await withSystem((tx) => tx.q<{ title: string; user_id: string }>(`SELECT title, user_id FROM notifications WHERE kind = 'client_approved' AND title LIKE 'Acme%'`));
    expect(notes.map((n) => n.user_id)).toContain(s.owner.id);
    expect(notes.map((n) => n.user_id)).not.toContain(s.member.id);

    await expect(asUser(s.viewerA.id, s.slug, (tx, ctx) => decideClientWeek(tx, ctx, { weekStart: week, status: "changes_requested" }))).rejects.toThrow(/Say what needs to change/);
    await asUser(s.viewerA.id, s.slug, (tx, ctx) => decideClientWeek(tx, ctx, { weekStart: week, status: "changes_requested", note: "Tuesday looks high" }));
    const changed = await asUser(s.owner.id, s.slug, (tx, ctx) => clientWeek(tx, ctx, { weekStart: week, clientId: s.acme }));
    expect(changed.decision).toMatchObject({ status: "changes_requested", note: "Tuesday looks high" });
    await asUser(s.viewerA.id, s.slug, (tx, ctx) => decideClientWeek(tx, ctx, { weekStart: week, status: "undo" }));
    expect((await asUser(s.viewerA.id, s.slug, (tx, ctx) => clientWeek(tx, ctx, { weekStart: week }))).decision).toBeNull();
  });

  it("only client viewers sign off, only on real, started weeks", async () => {
    const s = await setup();
    const week = weekStartOf(day, 1);
    await expect(asUser(s.member.id, s.slug, (tx, ctx) => decideClientWeek(tx, ctx, { weekStart: week, status: "approved" }))).rejects.toThrow(/permission/);
    const notMonday = week.slice(0, 8) + String(Number(week.slice(8)) + 1).padStart(2, "0");
    await expect(asUser(s.viewerA.id, s.slug, (tx, ctx) => decideClientWeek(tx, ctx, { weekStart: notMonday, status: "approved" }))).rejects.toThrow();
    const future = weekStartOf(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10), 1);
    await expect(asUser(s.viewerA.id, s.slug, (tx, ctx) => decideClientWeek(tx, ctx, { weekStart: future, status: "approved" }))).rejects.toThrow(/hasn't started/);
  });
});

describe("slot comments", () => {
  it("lets a client comment on their slots only, and notifies the person and managers", async () => {
    const s = await setup();
    await asUser(s.viewerA.id, s.slug, (tx, ctx) => addSlotComment(tx, ctx, { userId: s.member.id, slotStart: at(9, 10), kind: "comment", body: "What was this block?" }));
    // A Bolt-only slot isn't theirs to see.
    await expect(
      asUser(s.viewerA.id, s.slug, (tx, ctx) => addSlotComment(tx, ctx, { userId: s.member.id, slotStart: at(9, 40), kind: "comment", body: "Hi" })),
    ).rejects.toThrow(/doesn't exist/);
    // The owner comments on the Bolt slot; Acme's viewer never sees it.
    await asUser(s.owner.id, s.slug, (tx, ctx) => addSlotComment(tx, ctx, { userId: s.member.id, slotStart: at(9, 40), kind: "comment", body: "Bolt note" }));
    const seenByA = await asUser(s.viewerA.id, s.slug, (tx, ctx) => listSlotComments(tx, ctx, { userId: s.member.id, ...dayRange }));
    expect(seenByA.map((c) => c.body)).toEqual(["What was this block?"]);
    const seenByMember = await asUser(s.member.id, s.slug, (tx, ctx) => listSlotComments(tx, ctx, { userId: s.member.id, ...dayRange }));
    expect(seenByMember.map((c) => c.body)).toEqual(["What was this block?", "Bolt note"]);
    const notified = await withSystem((tx) => tx.q<{ user_id: string; href: string }>(`SELECT user_id, href FROM notifications WHERE kind = 'slot_comment' AND title LIKE 'Ada Acme%'`));
    expect(notified.map((n) => n.user_id).sort()).toEqual([s.member.id, s.owner.id].sort());
    expect(notified[0].href).toContain(`member=${s.member.id}`);
    // Comments must sit on a slot boundary with tracked time.
    await expect(
      asUser(s.viewerA.id, s.slug, (tx, ctx) => addSlotComment(tx, ctx, { userId: s.member.id, slotStart: at(9, 12), kind: "comment", body: "x" })),
    ).rejects.toThrow(/10-minute slot/);
  });

  it("removal requests are resolved by the person or a manager, and removing deletes the time", async () => {
    const s = await setup();
    const id = await asUser(s.viewerA.id, s.slug, (tx, ctx) =>
      addSlotComment(tx, ctx, { userId: s.member.id, slotStart: at(9, 20), kind: "removal_request", body: "No activity here" }),
    );
    await expect(
      asUser(s.viewerA.id, s.slug, (tx, ctx) => addSlotComment(tx, ctx, { userId: s.member.id, slotStart: at(9, 20), kind: "removal_request", body: "Again" })),
    ).rejects.toThrow(/already an open request/);
    // Clients can't resolve their own request, and neither can the other client.
    await expect(asUser(s.viewerA.id, s.slug, (tx, ctx) => resolveRemovalRequest(tx, ctx, { id, outcome: "removed" }))).rejects.toThrow(/Only the person/);
    await expect(asUser(s.viewerB.id, s.slug, (tx, ctx) => resolveRemovalRequest(tx, ctx, { id, outcome: "kept" }))).rejects.toThrow(/Only the person/);

    const removed = await asUser(s.owner.id, s.slug, (tx, ctx) => resolveRemovalRequest(tx, ctx, { id, outcome: "removed", reply: "Done, sorry about that" }));
    expect(removed).toBe(600);
    const o = await asUser(s.viewerA.id, s.slug, (tx, ctx) => portalOverview(tx, ctx));
    expect(o.totals.allSeconds).toBe(25 * 60);
    const thread = await asUser(s.member.id, s.slug, (tx, ctx) => listSlotComments(tx, ctx, { userId: s.member.id, ...dayRange }));
    expect(thread.map((c) => [c.kind, c.resolution])).toEqual([
      ["removal_request", "removed"],
      ["comment", null],
    ]);
    await expect(asUser(s.owner.id, s.slug, (tx, ctx) => resolveRemovalRequest(tx, ctx, { id, outcome: "kept" }))).rejects.toThrow(/already resolved/);
    const told = await withSystem((tx) => tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND kind = 'slot_removal_removed'`, [s.viewerA.id]));
    expect(told!.n).toBe(1);
  });

  it("the person who tracked it can keep the time; authors can withdraw open comments", async () => {
    const s = await setup();
    const id = await asUser(s.viewerA.id, s.slug, (tx, ctx) =>
      addSlotComment(tx, ctx, { userId: s.member.id, slotStart: at(9, 0), kind: "removal_request", body: "Looks idle" }),
    );
    await asUser(s.member.id, s.slug, (tx, ctx) => resolveRemovalRequest(tx, ctx, { id, outcome: "kept", reply: "I was on a call" }));
    expect((await asUser(s.viewerA.id, s.slug, (tx, ctx) => portalOverview(tx, ctx))).totals.allSeconds).toBe(35 * 60);
    await expect(asUser(s.viewerA.id, s.slug, (tx, ctx) => deleteSlotComment(tx, ctx, id))).rejects.toThrow(/stay on record/);

    const c = await asUser(s.viewerA.id, s.slug, (tx, ctx) => addSlotComment(tx, ctx, { userId: s.member.id, slotStart: at(9, 0), kind: "comment", body: "Thanks" }));
    await expect(asUser(s.viewerB.id, s.slug, (tx, ctx) => deleteSlotComment(tx, ctx, c))).rejects.toThrow(/permission/);
    await asUser(s.viewerA.id, s.slug, (tx, ctx) => deleteSlotComment(tx, ctx, c));
    // People can't ask to remove their own time.
    await expect(
      asUser(s.member.id, s.slug, (tx, ctx) => addSlotComment(tx, ctx, { userId: s.member.id, slotStart: at(9, 0), kind: "removal_request", body: "x" })),
    ).rejects.toThrow(/your own time/);
  });
});
