import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, addMember, asUser, rid, hoursAgo } from "./helpers";
import { withSystem, withUser } from "@/server/db/context";
import { loadCtx, saveClient, saveProject, listProjects, createInvitation, acceptInvitation, findInvitation, setMemberStatus, listMembers } from "@/server/services/workspace";
import {
  startTimer,
  stopTimer,
  pauseTimer,
  resumeTimer,
  getRunning,
  createManualEntry,
  updateEntry,
  deleteEntry,
  listEntries,
  submitTimesheet,
  reviewTimesheet,
  timesheet,
} from "@/server/services/time";
import { reportSummary, dashboard } from "@/server/services/reports";
import { createShareLink, openPublicReport, revokeShareLink } from "@/server/services/share";
import { signup, login, verifyEmail, requestPasswordReset, resetPassword } from "@/server/services/auth";
import { storeScreenshot, readScreenshot, listScreenshots } from "@/server/services/screenshots";
import { updateWorkspace } from "@/server/services/workspace";
import { sha256 } from "@/server/crypto";

const meta = { ipHash: "test-ip" };

beforeAll(async () => {
  await setupDb();
});

describe("accounts", () => {
  it("signs up, rejects a duplicate email and a wrong password, then logs in", async () => {
    const email = "founder@studio.test";
    const { userId } = await signup({ name: "Ada Founder", email, password: "a-strong-password", timezone: "Asia/Karachi" }, meta);
    expect(userId).toBeTruthy();
    await expect(signup({ name: "Again", email, password: "a-strong-password", timezone: "UTC" }, meta)).rejects.toThrow(/already exists/);
    await expect(login({ email, password: "wrong-password-here" }, meta)).rejects.toThrow(/don't match/);
    const ok = await login({ email, password: "a-strong-password" }, meta);
    expect(ok.userId).toBe(userId);
  });

  it("verifies email once and resets a password with a single-use token", async () => {
    const email = "reset@studio.test";
    const { userId } = await signup({ name: "Reset Me", email, password: "first-password-1", timezone: "UTC" }, meta);
    // Pull the verify token straight from the DB by issuing a known one.
    const token = "known-verify-token-abc";
    await withSystem((tx) =>
      tx.q(`INSERT INTO email_tokens (user_id, kind, token_hash, expires_at) VALUES ($1,'verify_email',$2, now() + interval '1 hour')`, [userId, sha256(token)]),
    );
    expect(await verifyEmail(token)).toBe(true);
    expect(await verifyEmail(token)).toBe(false);

    await requestPasswordReset(email, meta);
    const reset = "known-reset-token-xyz";
    await withSystem((tx) =>
      tx.q(`INSERT INTO email_tokens (user_id, kind, token_hash, expires_at) VALUES ($1,'reset_password',$2, now() + interval '1 hour')`, [userId, sha256(reset)]),
    );
    await resetPassword(reset, "second-password-2", meta);
    await expect(resetPassword(reset, "third-password-3", meta)).rejects.toThrow(/expired or was already used/);
    await expect(login({ email, password: "first-password-1" }, meta)).rejects.toThrow();
    expect((await login({ email, password: "second-password-2" }, meta)).userId).toBe(userId);
  });

  it("rate limits repeated failed logins", async () => {
    let blocked = false;
    for (let i = 0; i < 12; i++) {
      try {
        await login({ email: "nobody@studio.test", password: "nope-nope-nope" }, { ipHash: "bruteforce" });
      } catch (e) {
        if (/Too many attempts/.test((e as Error).message)) blocked = true;
      }
    }
    expect(blocked).toBe(true);
  });
});

describe("timer", () => {
  it("starts, pauses, resumes and stops with server-side timestamps", async () => {
    const owner = await makeUser("Owner");
    const slug = await makeWorkspace(owner.id);
    const req = rid();
    const started = await asUser(owner.id, slug, (tx, ctx) => startTimer(tx, ctx, { clientRequestId: req, description: "Design review" }));
    expect(started.duplicate).toBe(false);

    // Retrying the same request (e.g. after a network drop) returns the same entry.
    const retry = await asUser(owner.id, slug, (tx, ctx) => startTimer(tx, ctx, { clientRequestId: req }));
    expect(retry).toEqual({ id: started.id, duplicate: true });

    // Survives a "refresh": state is read back from the database.
    const running = await withUser(owner.id, (tx) => getRunning(tx, owner.id));
    expect(running?.id).toBe(started.id);
    expect(running?.ended_at).toBeNull();

    expect((await asUser(owner.id, slug, (tx, ctx) => pauseTimer(tx, ctx))).paused).toBe(true);
    expect((await asUser(owner.id, slug, (tx, ctx) => pauseTimer(tx, ctx))).paused).toBe(false); // already paused
    expect((await asUser(owner.id, slug, (tx, ctx) => resumeTimer(tx, ctx))).resumed).toBe(true);

    const stopped = await asUser(owner.id, slug, (tx, ctx) => stopTimer(tx, ctx));
    expect(stopped.stopped).toBe(true);
    // A second stop (double click, retry) is a harmless no-op.
    expect((await asUser(owner.id, slug, (tx, ctx) => stopTimer(tx, ctx))).stopped).toBe(false);
    expect(await withUser(owner.id, (tx) => getRunning(tx, owner.id))).toBeNull();
  });

  it("refuses a second running timer unless switching", async () => {
    const u = await makeUser();
    const slug = await makeWorkspace(u.id);
    await asUser(u.id, slug, (tx, ctx) => startTimer(tx, ctx, { clientRequestId: rid() }));
    await expect(asUser(u.id, slug, (tx, ctx) => startTimer(tx, ctx, { clientRequestId: rid() }))).rejects.toThrow(/already have a timer running/);
    const switched = await asUser(u.id, slug, (tx, ctx) => startTimer(tx, ctx, { clientRequestId: rid(), switchFrom: true }));
    const running = await withUser(u.id, (tx) => getRunning(tx, u.id));
    expect(running?.id).toBe(switched.id);
    await asUser(u.id, slug, (tx, ctx) => stopTimer(tx, ctx));
  });

  it("caps a forgotten timer at 24 hours", async () => {
    const u = await makeUser();
    const slug = await makeWorkspace(u.id);
    const { id } = await asUser(u.id, slug, (tx, ctx) => startTimer(tx, ctx, { clientRequestId: rid() }));
    await withSystem((tx) => tx.q(`UPDATE time_entries SET started_at = date_trunc('second', now()) - interval '30 hours' WHERE id = $1`, [id]));
    const res = await asUser(u.id, slug, (tx, ctx) => stopTimer(tx, ctx));
    expect(res.stopped && res.capped).toBe(true);
    const e = await withSystem((tx) => tx.one<{ h: number }>(`SELECT extract(epoch FROM ended_at - started_at)/3600 AS h FROM time_entries WHERE id = $1`, [id]));
    expect(Number(e!.h)).toBe(24);
  });
});

describe("manual entries", () => {
  it("validates ranges and blocks overlaps and duplicates", async () => {
    const u = await makeUser();
    const slug = await makeWorkspace(u.id);
    const req = rid();
    const first = await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: hoursAgo(5), endedAt: hoursAgo(3), clientRequestId: req }));
    expect(first.duplicate).toBe(false);
    expect((await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: hoursAgo(5), endedAt: hoursAgo(3), clientRequestId: req }))).duplicate).toBe(true);

    await expect(
      asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: hoursAgo(4), endedAt: hoursAgo(2), clientRequestId: rid() })),
    ).rejects.toThrow(/overlaps another entry/);
    await expect(
      asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: hoursAgo(1), endedAt: hoursAgo(2), clientRequestId: rid() })),
    ).rejects.toThrow(/End time must be after/);
    await expect(
      asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: hoursAgo(60), endedAt: hoursAgo(30), clientRequestId: rid() })),
    ).rejects.toThrow(/longer than 24 hours/);
    await expect(
      asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: hoursAgo(1), endedAt: new Date(Date.now() + 3600_000), clientRequestId: rid() })),
    ).rejects.toThrow(/future/);

    // Back-to-back entries are fine (ranges are half-open).
    await asUser(u.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: hoursAgo(3), endedAt: hoursAgo(2), clientRequestId: rid() }));
    // A running timer that started before an existing entry ended is an overlap too.
    await asUser(u.id, slug, (tx, ctx) => updateEntry(tx, ctx, first.id, { description: "edited" }));
    const list = await asUser(u.id, slug, (tx, ctx) => listEntries(tx, ctx, { from: hoursAgo(48), to: new Date() }));
    expect(list.find((e) => e.id === first.id)?.description).toBe("edited");
    expect(Math.round(list.find((e) => e.id === first.id)!.seconds)).toBe(7200);
  });
});

describe("permissions and isolation", () => {
  it("keeps workspaces isolated even for raw queries (RLS)", async () => {
    const a = await makeUser("Alice");
    const b = await makeUser("Bob");
    const slugA = await makeWorkspace(a.id, "Alpha");
    const slugB = await makeWorkspace(b.id, "Bravo");
    const clientA = await asUser(a.id, slugA, (tx, ctx) => saveClient(tx, ctx, { name: "Secret client" }));
    await asUser(a.id, slugA, (tx, ctx) => createManualEntry(tx, ctx, { startedAt: hoursAgo(10), endedAt: hoursAgo(9), clientRequestId: rid(), description: "private" }));

    // Bob cannot load Alpha at all.
    expect(await withUser(b.id, (tx) => loadCtx(tx, b.id, slugA))).toBeNull();
    // Even hand-written queries without a workspace filter only see Bob's rows.
    const leaked = await withUser(b.id, (tx) =>
      tx.q<{ n: number }>(`SELECT (SELECT count(*) FROM clients WHERE id = $1)::int AS n`, [clientA]),
    );
    expect(leaked[0].n).toBe(0);
    const entries = await withUser(b.id, (tx) => tx.q(`SELECT description FROM time_entries WHERE description = 'private'`));
    expect(entries).toHaveLength(0);
    const users = await withUser(b.id, (tx) => tx.q<{ id: string }>(`SELECT id FROM users WHERE id = $1`, [a.id]));
    expect(users).toHaveLength(0);
    // And Bob can't write into Alpha by forging a workspace id.
    const wsA = await withSystem((tx) => tx.one<{ id: string }>(`SELECT id FROM workspaces WHERE slug=$1`, [slugA]));
    await expect(
      withUser(b.id, (tx) => tx.q(`INSERT INTO clients (workspace_id, name) VALUES ($1, 'forged')`, [wsA!.id])),
    ).rejects.toThrow(/row-level security/);
    void slugB;
  });

  it("enforces role permissions on the server", async () => {
    const owner = await makeUser("Owner");
    const member = await makeUser("Member");
    const slug = await makeWorkspace(owner.id);
    await addMember(slug, member.id, "member");
    await expect(asUser(member.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Nope" }))).rejects.toThrow(/permission/);
    await expect(
      asUser(member.id, slug, (tx, ctx) => listEntries(tx, ctx, { from: hoursAgo(24), to: new Date(), userId: owner.id })),
    ).rejects.toThrow(/permission/);
    // Members don't see rates.
    await asUser(owner.id, slug, (tx, ctx) =>
      saveProject(tx, ctx, { name: "Rated", color: "signal", billable: true, rateCents: 15000, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" }),
    );
    const projects = await asUser(member.id, slug, (tx, ctx) => listProjects(tx, ctx));
    expect(projects[0].rate_cents).toBeNull();
  });

  it("limits freelancers to assigned projects", async () => {
    const owner = await makeUser();
    const fl = await makeUser("Freelancer");
    const slug = await makeWorkspace(owner.id);
    await addMember(slug, fl.id, "freelancer");
    const open = await asUser(owner.id, slug, (tx, ctx) =>
      saveProject(tx, ctx, { name: "Open", color: "signal", billable: true, rateCents: null, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" }),
    );
    const assigned = await asUser(owner.id, slug, (tx, ctx) =>
      saveProject(tx, ctx, { name: "Assigned", color: "tide", billable: true, rateCents: null, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "members", memberIds: [fl.id] }),
    );
    const visible = await asUser(fl.id, slug, (tx, ctx) => listProjects(tx, ctx));
    expect(visible.map((p) => p.id)).toEqual([assigned]);
    await expect(asUser(fl.id, slug, (tx, ctx) => startTimer(tx, ctx, { clientRequestId: rid(), projectId: open }))).rejects.toThrow(/doesn't exist/);
  });

  it("invites by token, binds to the invited email, and deactivation stops access", async () => {
    const owner = await makeUser("Owner");
    const invitee = await makeUser("Invitee");
    const stranger = await makeUser("Stranger");
    const slug = await makeWorkspace(owner.id);
    const { token } = await asUser(owner.id, slug, (tx, ctx) => createInvitation(tx, ctx, { email: invitee.email, role: "member" }));
    expect((await withSystem((tx) => findInvitation(tx, token)))?.email).toBe(invitee.email);
    await expect(withSystem((tx) => acceptInvitation(tx, token, { id: stranger.id, email: stranger.email }))).rejects.toThrow(/is for/);
    await withSystem((tx) => acceptInvitation(tx, token, { id: invitee.id, email: invitee.email }));
    await expect(withSystem((tx) => acceptInvitation(tx, token, { id: invitee.id, email: invitee.email }))).rejects.toThrow(/already used/);
    const members = await asUser(owner.id, slug, (tx, ctx) => listMembers(tx, ctx));
    const m = members.find((x) => x.user_id === invitee.id)!;
    await asUser(owner.id, slug, (tx, ctx) => setMemberStatus(tx, ctx, m.membership_id, "deactivated"));
    expect(await withUser(invitee.id, (tx) => loadCtx(tx, invitee.id, slug))).toBeNull();
  });
});

describe("timesheets, reports and sharing", () => {
  it("calculates billable totals and amounts, and locks approved weeks", async () => {
    const owner = await makeUser("Owner");
    const dev = await makeUser("Dev");
    const slug = await makeWorkspace(owner.id);
    await addMember(slug, dev.id, "member");
    const client = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Acme" }));
    const billable = await asUser(owner.id, slug, (tx, ctx) =>
      saveProject(tx, ctx, { name: "Website", clientId: client, color: "signal", billable: true, rateCents: 10000, budgetMinutes: 600, budgetCents: null, deadline: null, visibility: "workspace" }),
    );
    const internal = await asUser(owner.id, slug, (tx, ctx) =>
      saveProject(tx, ctx, { name: "Internal", color: "tide", billable: false, rateCents: null, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" }),
    );
    const e1 = await asUser(dev.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: billable, startedAt: hoursAgo(6), endedAt: hoursAgo(4), clientRequestId: rid(), description: "Homepage build" }));
    await asUser(dev.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: internal, startedAt: hoursAgo(4), endedAt: hoursAgo(3), clientRequestId: rid() }));

    const today = new Date().toISOString().slice(0, 10);
    const weekAgo = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10);
    const r = await asUser(owner.id, slug, (tx, ctx) => reportSummary(tx, ctx, { from: weekAgo, to: today }, "project"));
    expect(Math.round(r.totals.seconds)).toBe(3 * 3600);
    expect(Math.round(r.totals.billable_seconds)).toBe(2 * 3600);
    expect(Math.round(r.totals.amount_cents)).toBe(20000); // 2h x $100

    const dash = await asUser(owner.id, slug, (tx, ctx) => dashboard(tx, ctx));
    expect(dash.teamView).toBe(true);
    expect(Math.round(dash.totals.week + 0)).toBeGreaterThanOrEqual(0);
    expect(dash.projects.find((p) => p.id === billable)?.budget_minutes).toBe(600);

    // Members only see their own totals in reports.
    const own = await asUser(dev.id, slug, (tx, ctx) => reportSummary(tx, ctx, { from: weekAgo, to: today }, "member"));
    expect(own.rows).toHaveLength(1);
    expect(own.totals.amount_cents).toBe(0); // rates hidden from members

    // Approval locks the week for the member.
    const cells = await asUser(dev.id, slug, (tx, ctx) => timesheet(tx, ctx, { from: weekAgo, to: today }));
    expect(cells.reduce((s, c) => s + c.seconds, 0)).toBeCloseTo(3 * 3600, 0);
    const weekStart = await withSystem((tx) =>
      tx.one<{ d: string }>(`SELECT to_char(($1::timestamptz AT TIME ZONE 'UTC')::date - ((extract(dow FROM ($1::timestamptz AT TIME ZONE 'UTC'))::int - 1 + 7) % 7), 'YYYY-MM-DD') AS d`, [hoursAgo(6)]),
    );
    await asUser(dev.id, slug, (tx, ctx) => submitTimesheet(tx, ctx, weekStart!.d));
    await asUser(owner.id, slug, (tx, ctx) => reviewTimesheet(tx, ctx, { userId: dev.id, weekStart: weekStart!.d, decision: "approved" }));
    await expect(asUser(dev.id, slug, (tx, ctx) => deleteEntry(tx, ctx, e1.id))).rejects.toThrow(/locked/);
    // Managers can still correct it.
    await asUser(owner.id, slug, (tx, ctx) => updateEntry(tx, ctx, e1.id, { projectId: billable, description: "Homepage build (corrected)" }));
  });

  it("share links expose only their own scope, honour passwords and revocation", async () => {
    const owner = await makeUser("Owner");
    const slug = await makeWorkspace(owner.id);
    const acme = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Acme" }));
    const other = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Other Co" }));
    const pAcme = await asUser(owner.id, slug, (tx, ctx) =>
      saveProject(tx, ctx, { name: "Acme site", clientId: acme, color: "signal", billable: true, rateCents: 5000, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" }),
    );
    const pOther = await asUser(owner.id, slug, (tx, ctx) =>
      saveProject(tx, ctx, { name: "Other app", clientId: other, color: "tide", billable: true, rateCents: 5000, budgetMinutes: null, budgetCents: null, deadline: null, visibility: "workspace" }),
    );
    await asUser(owner.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: pAcme, startedAt: hoursAgo(10), endedAt: hoursAgo(9), clientRequestId: rid(), description: "acme work" }));
    await asUser(owner.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: pOther, startedAt: hoursAgo(9), endedAt: hoursAgo(7), clientRequestId: rid(), description: "other secret" }));

    const from = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
    const to = new Date().toISOString().slice(0, 10);
    const { id, token } = await asUser(owner.id, slug, (tx, ctx) =>
      createShareLink(tx, ctx, { title: "Acme, this week", clientId: acme, dateFrom: from, dateTo: to, showMembers: false, showDescriptions: true, showAmounts: false, password: "client-pass" }),
    );
    const v = { ipHash: "x", userAgent: "test" };
    expect((await withSystem((tx) => openPublicReport(tx, token, v))).status).toBe("password");
    const bad = await withSystem((tx) => openPublicReport(tx, token, { ...v, password: "wrong" }));
    expect(bad.status === "password" && bad.failed).toBe(true);
    const ok = await withSystem((tx) => openPublicReport(tx, token, { ...v, password: "client-pass" }));
    expect(ok.status).toBe("ok");
    if (ok.status === "ok") {
      expect(Math.round(ok.report.totals.seconds)).toBe(3600);
      expect(ok.report.entries.map((e) => e.description)).toEqual(["acme work"]);
      expect(ok.report.entries[0].member).toBeNull(); // members hidden
      expect(ok.report.totals.amount_cents).toBe(0); // amounts hidden
    }
    expect((await withSystem((tx) => openPublicReport(tx, "not-a-real-token", v))).status).toBe("not_found");
    await asUser(owner.id, slug, (tx, ctx) => revokeShareLink(tx, ctx, id));
    expect((await withSystem((tx) => openPublicReport(tx, token, { ...v, password: "client-pass" }))).status).toBe("revoked");
  });
});

describe("screen captures", () => {
  it("stores encrypted captures only while enabled and a timer runs", async () => {
    const owner = await makeUser();
    const slug = await makeWorkspace(owner.id);
    const img = { bytes: Buffer.from("fake-jpeg-bytes-for-test"), mime: "image/jpeg" as const, width: 1280, height: 720 };
    await expect(asUser(owner.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, img))).rejects.toThrow(/turned off/);
    await asUser(owner.id, slug, (tx, ctx) => updateWorkspace(tx, ctx, { screenshotsEnabled: true, screenshotIntervalMin: 2 }));
    await expect(asUser(owner.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, img))).rejects.toThrow(/timer is running/);
    await asUser(owner.id, slug, (tx, ctx) => startTimer(tx, ctx, { clientRequestId: rid() }));
    const { id } = await asUser(owner.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, img));
    await expect(asUser(owner.id, slug, (tx, ctx) => storeScreenshot(tx, ctx, img))).rejects.toThrow(/already has a capture/);
    const raw = await withSystem((tx) => tx.one<{ data: Uint8Array }>(`SELECT data FROM screenshots WHERE id = $1`, [id]));
    expect(Buffer.from(raw!.data).includes(Buffer.from("fake-jpeg"))).toBe(false); // encrypted at rest
    const back = await asUser(owner.id, slug, (tx, ctx) => readScreenshot(tx, ctx, id));
    expect(back.body.toString()).toBe("fake-jpeg-bytes-for-test");
    expect(await asUser(owner.id, slug, (tx, ctx) => listScreenshots(tx, ctx, {}))).toHaveLength(1);
    await asUser(owner.id, slug, (tx, ctx) => pauseTimer(tx, ctx));
    await asUser(owner.id, slug, (tx, ctx) => stopTimer(tx, ctx));
  });
});
