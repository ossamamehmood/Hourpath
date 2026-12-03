import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, asUser, rid } from "./helpers";
import { withSystem } from "@/server/db/context";
import { sha256 } from "@/server/crypto";
import {
  authenticateDevice,
  decideDeviceCode,
  deviceLogin,
  listDevices,
  normalizeUserCode,
  pollDeviceCode,
  revokeDevice,
  startDeviceCode,
} from "@/server/services/devices";
import { recordActivity } from "@/server/services/activity";
import { createManualEntry, getRunning, startTimer, stopTimer, listEntries } from "@/server/services/time";
import { storeScreenshot } from "@/server/services/screenshots";
import { listSlots, deleteSlot, slotStartOf } from "@/server/services/slots";
import { updateWorkspace } from "@/server/services/workspace";
import { requestPasswordReset, resetPassword } from "@/server/services/auth";

const meta = { ipHash: "device-test-ip" };
const PASSWORD = "correct horse battery";
const bearer = (t: string) => `Bearer ${t}`;

beforeAll(async () => {
  await setupDb();
});

describe("desktop sign-in", () => {
  it("issues a token for email and password, and stores only its hash", async () => {
    const u = await makeUser("Desk");
    const res = await deviceLogin({ email: u.email, password: PASSWORD, deviceName: "  Studio   PC ", platform: "windows", appVersion: "1.0.0" }, meta);
    expect(res.token).toMatch(/^hpd_[A-Za-z0-9_-]{40,}$/);
    const row = await withSystem((tx) => tx.one<{ token_hash: string; name: string }>(`SELECT token_hash, name FROM device_tokens WHERE id = $1`, [res.deviceId]));
    expect(row!.token_hash).toBe(sha256(res.token));
    expect(row!.token_hash).not.toContain(res.token.slice(4, 20));
    expect(row!.name).toBe("Studio PC");
    expect(await authenticateDevice(bearer(res.token))).toEqual({ deviceId: res.deviceId, userId: u.id });
  });

  it("rejects a wrong password and malformed or unknown tokens", async () => {
    const u = await makeUser();
    await expect(deviceLogin({ email: u.email, password: "nope-nope-nope", deviceName: "X", platform: "windows" }, meta)).rejects.toThrow(/don't match/);
    expect(await authenticateDevice(null)).toBeNull();
    expect(await authenticateDevice("Bearer nonsense")).toBeNull();
    expect(await authenticateDevice(bearer("hpd_" + "a".repeat(43)))).toBeNull();
    // A session cookie value is never accepted as a device token.
    expect(await authenticateDevice(bearer("a".repeat(43)))).toBeNull();
  });

  it("approves a browser code once, then the code is spent", async () => {
    const u = await makeUser();
    const start = await startDeviceCode({ deviceName: "Laptop", platform: "windows" }, meta);
    expect(start.userCode).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(await pollDeviceCode(start.deviceCode, null, meta)).toEqual({ status: "pending" });
    // Lowercase and without the dash still works.
    await decideDeviceCode(u.id, start.userCode.replace("-", "").toLowerCase(), true, meta);
    const ok = await pollDeviceCode(start.deviceCode, "1.0.0", meta);
    expect(ok.status).toBe("approved");
    if (ok.status !== "approved") return;
    expect(ok.userId).toBe(u.id);
    expect((await authenticateDevice(bearer(ok.token)))?.userId).toBe(u.id);
    // A second poll can't mint another token.
    expect(await pollDeviceCode(start.deviceCode, null, meta)).toEqual({ status: "expired" });
    // Nor can the code be approved again.
    await expect(decideDeviceCode(u.id, start.userCode, true, meta)).rejects.toThrow(/expired or was already used/);
  });

  it("declined and unknown codes never produce a token", async () => {
    const u = await makeUser();
    const start = await startDeviceCode({ deviceName: "Laptop", platform: "windows" }, meta);
    await decideDeviceCode(u.id, start.userCode, false, meta);
    expect(await pollDeviceCode(start.deviceCode, null, meta)).toEqual({ status: "expired" });
    expect(await pollDeviceCode("made-up", null, meta)).toEqual({ status: "expired" });
    expect(normalizeUserCode("abc")).toBeNull();
    await expect(decideDeviceCode(u.id, "ZZZZ-ZZZZ", true, meta)).rejects.toThrow(/expired or was already used/);
  });

  it("revoking, or a password reset, signs the app out", async () => {
    const u = await makeUser();
    const a = await deviceLogin({ email: u.email, password: PASSWORD, deviceName: "A", platform: "windows" }, meta);
    const b = await deviceLogin({ email: u.email, password: PASSWORD, deviceName: "B", platform: "windows" }, meta);
    expect((await listDevices(u.id)).map((d) => d.name).sort()).toEqual(["A", "B"]);

    // Someone else can't revoke my device.
    const other = await makeUser();
    await expect(revokeDevice(other.id, a.deviceId, meta)).rejects.toThrow();
    await revokeDevice(u.id, a.deviceId, meta);
    expect(await authenticateDevice(bearer(a.token))).toBeNull();
    expect((await listDevices(u.id)).map((d) => d.name)).toEqual(["B"]);

    await requestPasswordReset(u.email, meta);
    const token = "reset-token-for-test";
    await withSystem((tx) =>
      tx.q(`INSERT INTO email_tokens (user_id, kind, token_hash, expires_at) VALUES ($1, 'reset_password', $2, now() + interval '1 hour')`, [u.id, sha256(token)]),
    );
    await resetPassword(token, "a brand new passphrase", meta);
    expect(await authenticateDevice(bearer(b.token))).toBeNull();
  });
});

describe("activity from the desktop app", () => {
  const slotAgo = (n: number) => new Date(slotStartOf(new Date()).getTime() - n * 600_000);

  async function setup(policy: { trackActivity?: boolean; trackApps?: boolean; trackWindowTitles?: boolean }) {
    const u = await makeUser();
    const slug = await makeWorkspace(u.id, "Act");
    await asUser(u.id, slug, (tx, ctx) => updateWorkspace(tx, ctx, policy));
    // Tracked time covering two whole slots, 3 and 2 slots ago.
    await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: slotAgo(3), endedAt: slotAgo(1), clientRequestId: rid() }));
    return { u, slug };
  }

  const report = (n: number, extra: Partial<Parameters<typeof recordActivity>[2][number]> = {}) => ({
    slotStart: slotAgo(n).toISOString(),
    activeSeconds: 450,
    keyboard: 900,
    mouse: 1300,
    apps: [
      { name: "Figma", title: "Client homepage v3", seconds: 400 },
      { name: "Slack", title: "#design", seconds: 200 },
    ],
    ...extra,
  });

  it("stores nothing while the workspace has tracking off", async () => {
    const { u, slug } = await setup({});
    expect(await asUser(u.id, slug, (tx, ctx) => recordActivity(tx, ctx, [report(3)]))).toEqual({ accepted: 0, skipped: 1 });
    const n = await withSystem((tx) => tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM activity_slots WHERE user_id = $1`, [u.id]));
    expect(n!.n).toBe(0);
  });

  it("stores counts and apps only for slots with tracked time, without window titles unless allowed", async () => {
    const { u, slug } = await setup({ trackActivity: true, trackApps: true });
    const res = await asUser(u.id, slug, (tx, ctx) =>
      recordActivity(tx, ctx, [
        report(3),
        report(2, { activeSeconds: 9999 }),
        report(6), // no tracked time
        { ...report(0), slotStart: new Date(Date.now() + 3600_000).toISOString() }, // future
        { ...report(3), slotStart: "2020-01-01T00:03:00Z" }, // not a slot boundary
      ]),
    );
    expect(res).toEqual({ accepted: 2, skipped: 3 });
    const view = await asUser(u.id, slug, (tx, ctx) => listSlots(tx, ctx, { userId: u.id, from: slotAgo(6), to: new Date() }));
    const pct = Object.fromEntries(view.slots.map((s) => [s.slotStart, s.activityPct]));
    expect(pct[slotAgo(3).toISOString()]).toBe(75);
    expect(pct[slotAgo(2).toISOString()]).toBe(100); // clamped to the tracked seconds
    expect(view.apps.map((a) => a.name)).toEqual(["Figma", "Slack"]);
    const titles = await withSystem((tx) => tx.q<{ window_title: string | null }>(`SELECT window_title FROM app_usage WHERE user_id = $1`, [u.id]));
    expect(titles.every((t) => t.window_title === null)).toBe(true);
  });

  it("keeps window titles when allowed, and replaces a slot that is sent again", async () => {
    const { u, slug } = await setup({ trackActivity: true, trackApps: true, trackWindowTitles: true });
    await asUser(u.id, slug, (tx, ctx) => recordActivity(tx, ctx, [report(3)]));
    await asUser(u.id, slug, (tx, ctx) => recordActivity(tx, ctx, [report(3, { activeSeconds: 300, apps: [{ name: "Figma", title: "Pricing page", seconds: 600 }] })]));
    const rows = await withSystem((tx) => tx.q<{ app_name: string; window_title: string; seconds: number }>(`SELECT app_name, window_title, seconds FROM app_usage WHERE user_id = $1`, [u.id]));
    expect(rows).toEqual([{ app_name: "Figma", window_title: "Pricing page", seconds: 600 }]);
    const act = await withSystem((tx) => tx.q<{ activity_pct: number }>(`SELECT activity_pct FROM activity_slots WHERE user_id = $1`, [u.id]));
    expect(act).toEqual([{ activity_pct: 50 }]);
  });

  it("deleting a slot removes its activity, and the app can't send it back", async () => {
    const { u, slug } = await setup({ trackActivity: true, trackApps: true });
    await asUser(u.id, slug, (tx, ctx) => recordActivity(tx, ctx, [report(3)]));
    await asUser(u.id, slug, (tx, ctx) => deleteSlot(tx, ctx, { userId: u.id, slotStart: slotAgo(3) }));
    expect(await asUser(u.id, slug, (tx, ctx) => recordActivity(tx, ctx, [report(3)]))).toEqual({ accepted: 0, skipped: 1 });
    const n = await withSystem((tx) => tx.one<{ n: number }>(`SELECT count(*)::int AS n FROM app_usage WHERE user_id = $1`, [u.id]));
    expect(n!.n).toBe(0);
  });

  it("refuses oversized batches", async () => {
    const { u, slug } = await setup({ trackActivity: true });
    const many = Array.from({ length: 40 }, () => report(3));
    await expect(asUser(u.id, slug, (tx, ctx) => recordActivity(tx, ctx, many))).rejects.toThrow(/at most/);
  });
});

describe("desktop screenshots", () => {
  const img = { bytes: Buffer.from("fake-webp-bytes-for-test"), mime: "image/webp" as const, width: 1920, height: 1080, source: "desktop" as const };

  it("accepts one capture per screen per interval", async () => {
    const u = await makeUser();
    const slug = await makeWorkspace(u.id, "Shots");
    await asUser(u.id, slug, (tx, ctx) => updateWorkspace(tx, ctx, { screenshotsEnabled: true, screenshotIntervalMin: 5 }));
    await asUser(u.id, slug, (tx, ctx) => startTimer(tx, ctx, { clientRequestId: rid() }));
    await asUser(u.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, { ...img, screenIndex: 0 }));
    await asUser(u.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, { ...img, screenIndex: 1 }));
    await expect(asUser(u.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, { ...img, screenIndex: 1 }))).rejects.toThrow(/already has a capture/);
    const rows = await withSystem((tx) => tx.q<{ source: string; screen_index: number }>(`SELECT source, screen_index FROM screenshots WHERE user_id = $1 ORDER BY screen_index`, [u.id]));
    expect(rows).toEqual([{ source: "desktop", screen_index: 0 }, { source: "desktop", screen_index: 1 }]);
  });

  it("accepts late uploads only for moments with tracked time", async () => {
    const u = await makeUser();
    const slug = await makeWorkspace(u.id, "Late");
    await asUser(u.id, slug, (tx, ctx) => updateWorkspace(tx, ctx, { screenshotsEnabled: true, screenshotIntervalMin: 5 }));
    const start = new Date(Date.now() - 3 * 3600_000);
    await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: start, endedAt: new Date(start.getTime() + 3600_000), clientRequestId: rid() }));
    const inside = new Date(start.getTime() + 20 * 60_000);
    const { id } = await asUser(u.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, { ...img, capturedAt: inside }));
    const row = await withSystem((tx) => tx.one<{ captured_at: Date; slot_start: Date }>(`SELECT captured_at, slot_start FROM screenshots WHERE id = $1`, [id]));
    expect(new Date(row!.captured_at).getTime()).toBe(inside.getTime());
    expect(new Date(row!.slot_start).getTime()).toBe(slotStartOf(inside).getTime());
    await expect(asUser(u.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, { ...img, capturedAt: new Date(Date.now() - 30 * 60_000) }))).rejects.toThrow(/No tracked time/);
    await expect(asUser(u.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, { ...img, capturedAt: new Date(Date.now() - 3 * 86_400_000) }))).rejects.toThrow(/out of range/);
  });
});

describe("one screenshot per screen per interval window", () => {
  it("accepts captures just either side of a window boundary, refuses a second in the same window", async () => {
    const u = await makeUser();
    const slug = await makeWorkspace(u.id, "Win");
    await asUser(u.id, slug, (tx, ctx) => updateWorkspace(tx, ctx, { screenshotsEnabled: true, screenshotIntervalMin: 10 }));
    const t0 = slotStartOf(new Date(Date.now() - 3 * 3600_000));
    await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: t0, endedAt: new Date(t0.getTime() + 3600_000), clientRequestId: rid() }));
    const img = { bytes: Buffer.from("w"), mime: "image/webp" as const, width: 1920, height: 1080, source: "desktop" as const };
    const shot = (sec: number) => asUser(u.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, { ...img, capturedAt: new Date(t0.getTime() + sec * 1000) }));
    await shot(590); // 9:59:50 in the first window
    await shot(610); // 10:00:10, the next window: fine, 20 seconds later
    await expect(shot(900)).rejects.toThrow(/already has a capture/); // same window as 610
    await shot(1250); // third window
  });
});

describe("idle time", () => {
  it("stops the timer at the moment idling began", async () => {
    const u = await makeUser();
    const slug = await makeWorkspace(u.id, "Idle");
    await withSystem(async (tx) => {
      const ws = await tx.one<{ id: string }>(`SELECT id FROM workspaces WHERE slug = $1`, [slug]);
      await tx.q(
        `INSERT INTO time_entries (workspace_id, user_id, started_at, source, client_request_id, created_by)
         VALUES ($1, $2, now() - interval '50 minutes', 'timer', $3, $2)`,
        [ws!.id, u.id, rid()],
      );
    });
    expect(await asUser(u.id, slug, (tx) => getRunning(tx, u.id))).not.toBeNull();
    const idleFrom = new Date(Date.now() - 20 * 60_000);
    await asUser(u.id, slug, (tx, ctx) => stopTimer(tx, ctx, { endAt: idleFrom }));
    const [e] = await asUser(u.id, slug, (tx, ctx) => listEntries(tx, ctx, { from: new Date(Date.now() - 86_400_000), to: new Date(Date.now() + 60_000) }));
    expect(Math.abs(new Date(e.ended_at!).getTime() - idleFrom.getTime())).toBeLessThan(1000);
    expect(Math.round(e.seconds / 60)).toBe(30);
  });
});
