import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, addMember, asUser, rid } from "./helpers";
import { withSystem, withUser } from "@/server/db/context";
import { createManualEntry, listEntries, startTimer, getRunning } from "@/server/services/time";
import { deleteSlot, listSlots, slotStartOf } from "@/server/services/slots";

beforeAll(async () => {
  await setupDb();
});

// 09:00 UTC two days ago, a slot boundary.
const day = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() - 2, 9, 0, 0));
const at = (h: number, m: number, s = 0) => new Date(day.getTime() + ((h - 9) * 3600 + m * 60 + s) * 1000);
const dayRange = { from: at(0, 0), to: new Date(at(0, 0).getTime() + 86_400_000) };

async function wsWithOwner() {
  const u = await makeUser("Owner");
  const slug = await makeWorkspace(u.id, "Slots");
  return { u, slug };
}

async function entrySpans(userId: string, slug: string) {
  const rows = await asUser(userId, slug, (tx, ctx) => listEntries(tx, ctx, { from: at(0, 0), to: new Date(Date.now() + 86_400_000) }));
  return rows
    .map((r) => [new Date(r.started_at).toISOString().slice(11, 16), r.ended_at ? new Date(r.ended_at).toISOString().slice(11, 16) : "running"])
    .sort((a, b) => a[0].localeCompare(b[0]));
}

describe("10-minute slots", () => {
  it("splits an entry into slots with the right seconds", async () => {
    const { u, slug } = await wsWithOwner();
    await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: at(9, 5), endedAt: at(9, 32), clientRequestId: rid() }));
    const view = await asUser(u.id, slug, (tx, ctx) => listSlots(tx, ctx, { userId: u.id, ...dayRange }));
    expect(view.slots.map((s) => [s.slotStart.slice(11, 16), s.trackedSeconds])).toEqual([
      ["09:00", 300],
      ["09:10", 600],
      ["09:20", 600],
      ["09:30", 120],
    ]);
    expect(view.trackedSeconds).toBe(27 * 60);
    expect(view.canDelete).toBe(true);
  });

  it("deleting a middle slot splits the entry around it", async () => {
    const { u, slug } = await wsWithOwner();
    await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: at(9, 5), endedAt: at(9, 32), clientRequestId: rid() }));
    const removed = await asUser(u.id, slug, (tx, ctx) => deleteSlot(tx, ctx, { userId: u.id, slotStart: at(9, 10) }));
    expect(removed).toBe(600);
    expect(await entrySpans(u.id, slug)).toEqual([
      ["09:05", "09:10"],
      ["09:20", "09:32"],
    ]);
    const view = await asUser(u.id, slug, (tx, ctx) => listSlots(tx, ctx, { userId: u.id, ...dayRange }));
    expect(view.trackedSeconds).toBe(17 * 60);
  });

  it("trims edges and removes entries that sit wholly inside the slot", async () => {
    const { u, slug } = await wsWithOwner();
    await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: at(10, 2), endedAt: at(10, 6), clientRequestId: rid() }));
    await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: at(10, 7), endedAt: at(10, 25), clientRequestId: rid() }));
    await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: at(9, 50), endedAt: at(10, 1), clientRequestId: rid() }));
    const removed = await asUser(u.id, slug, (tx, ctx) => deleteSlot(tx, ctx, { userId: u.id, slotStart: at(10, 0) }));
    expect(removed).toBe(60 + 4 * 60 + 3 * 60);
    expect(await entrySpans(u.id, slug)).toEqual([
      ["09:50", "10:00"],
      ["10:10", "10:25"],
    ]);
  });

  it("deletes the slot's screenshots and activity, and records it in the audit log", async () => {
    const { u, slug } = await wsWithOwner();
    await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: at(11, 0), endedAt: at(11, 30), clientRequestId: rid() }));
    const wsId = await withSystem(async (tx) => (await tx.one<{ id: string }>(`SELECT id FROM workspaces WHERE slug = $1`, [slug]))!.id);
    await withSystem(async (tx) => {
      await tx.q(`INSERT INTO activity_slots (workspace_id, user_id, slot_start, source, activity_pct) VALUES ($1,$2,$3,'desktop',72)`, [wsId, u.id, at(11, 10)]);
      await tx.q(`INSERT INTO app_usage (workspace_id, user_id, slot_start, app_name, seconds) VALUES ($1,$2,$3,'Figma',540)`, [wsId, u.id, at(11, 10)]);
      await tx.q(
        `INSERT INTO screenshots (workspace_id, user_id, captured_at, slot_start, mime, width, height, bytes, data) VALUES ($1,$2,$3,$4,'image/webp',100,60,4,'\\x00010203')`,
        [wsId, u.id, at(11, 14), at(11, 10)],
      );
    });
    const before = await asUser(u.id, slug, (tx, ctx) => listSlots(tx, ctx, { userId: u.id, ...dayRange }));
    const s = before.slots.find((x) => x.slotStart.slice(11, 16) === "11:10")!;
    expect(s.activityPct).toBe(72);
    expect(s.topApp).toBe("Figma");
    expect(s.screenshots).toHaveLength(1);
    expect(before.apps).toEqual([{ name: "Figma", seconds: 540, pct: 100 }]);

    await asUser(u.id, slug, (tx, ctx) => deleteSlot(tx, ctx, { userId: u.id, slotStart: at(11, 10) }));
    const left = await withSystem((tx) =>
      tx.one<{ shots: number; act: number; apps: number; audit: number }>(
        `SELECT (SELECT count(*)::int FROM screenshots WHERE user_id = $1) AS shots,
                (SELECT count(*)::int FROM activity_slots WHERE user_id = $1) AS act,
                (SELECT count(*)::int FROM app_usage WHERE user_id = $1) AS apps,
                (SELECT count(*)::int FROM audit_events WHERE actor_id = $1 AND action = 'time.slot_deleted') AS audit`,
        [u.id],
      ),
    );
    expect(left).toEqual({ shots: 0, act: 0, apps: 0, audit: 1 });
  });

  it("keeps a running timer running when a past slot inside it is deleted", async () => {
    const { u, slug } = await wsWithOwner();
    // Started 35 minutes ago, still running.
    await asUser(u.id, slug, async (tx, ctx) => {
      await startTimer(tx, ctx, { clientRequestId: rid() });
      await tx.q(`UPDATE time_entries SET started_at = now() - interval '35 minutes' WHERE user_id = $1 AND ended_at IS NULL`, [u.id]);
    });
    const past = slotStartOf(new Date(Date.now() - 25 * 60_000));
    await asUser(u.id, slug, (tx, ctx) => deleteSlot(tx, ctx, { userId: u.id, slotStart: past }));
    const running = await withUser(u.id, (tx) => getRunning(tx, u.id));
    expect(running).toBeTruthy();
    expect(new Date(running!.started_at).getTime()).toBe(past.getTime() + 600_000);
    const stopped = await withSystem((tx) =>
      tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM time_entries WHERE user_id = $1 AND deleted_at IS NULL AND ended_at = $2`, [u.id, past]),
    );
    expect(stopped!.n).toBe(1);
  });

  it("refuses a slot that hasn't ended and a time that isn't a slot start", async () => {
    const { u, slug } = await wsWithOwner();
    await expect(asUser(u.id, slug, (tx, ctx) => deleteSlot(tx, ctx, { userId: u.id, slotStart: slotStartOf(new Date()) }))).rejects.toThrow(/isn't over yet/);
    await expect(asUser(u.id, slug, (tx, ctx) => deleteSlot(tx, ctx, { userId: u.id, slotStart: at(9, 3) }))).rejects.toThrow(/start of a 10-minute slot/);
  });

  it("enforces who may delete whose time", async () => {
    const { u: owner, slug } = await wsWithOwner();
    const member = await makeUser("Member");
    const manager = await makeUser("Manager");
    await addMember(slug, member.id, "member");
    await addMember(slug, manager.id, "manager");
    await asUser(member.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: at(13, 0), endedAt: at(14, 0), clientRequestId: rid() }));
    await asUser(owner.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: at(13, 0), endedAt: at(14, 0), clientRequestId: rid() }));

    // A member can't delete (or even list) someone else's slots.
    await expect(asUser(member.id, slug, (tx, ctx) => deleteSlot(tx, ctx, { userId: owner.id, slotStart: at(13, 0) }))).rejects.toThrow();
    await expect(asUser(member.id, slug, (tx, ctx) => listSlots(tx, ctx, { userId: owner.id, ...dayRange }))).rejects.toThrow();
    // A manager can.
    expect(await asUser(manager.id, slug, (tx, ctx) => deleteSlot(tx, ctx, { userId: member.id, slotStart: at(13, 0) }))).toBe(600);
    // When the workspace turns self-deletion off, members can't delete their own.
    await withSystem((tx) => tx.q(`UPDATE workspaces SET allow_slot_delete = false WHERE slug = $1`, [slug]));
    await expect(asUser(member.id, slug, (tx, ctx) => deleteSlot(tx, ctx, { userId: member.id, slotStart: at(13, 10) }))).rejects.toThrow(/doesn't allow/);
    expect((await asUser(member.id, slug, (tx, ctx) => listSlots(tx, ctx, { userId: member.id, ...dayRange }))).canDelete).toBe(false);
  });

  it("keeps activity and app data inside its workspace", async () => {
    const a = await wsWithOwner();
    const b = await wsWithOwner();
    const wsA = await withSystem(async (tx) => (await tx.one<{ id: string }>(`SELECT id FROM workspaces WHERE slug = $1`, [a.slug]))!.id);
    await withSystem((tx) =>
      tx.q(`INSERT INTO activity_slots (workspace_id, user_id, slot_start, source, activity_pct) VALUES ($1,$2,$3,'desktop',50)`, [wsA, a.u.id, at(15, 0)]),
    );
    const seen = await asUser(b.u.id, b.slug, (tx) => tx.q(`SELECT * FROM activity_slots`));
    expect(seen).toHaveLength(0);
    // Device tokens are never readable from a user transaction.
    const tokens = await withUser(a.u.id, (tx) => tx.q(`SELECT * FROM device_tokens`));
    expect(tokens).toHaveLength(0);
  });
});
