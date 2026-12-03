import { beforeAll, describe, expect, it } from "vitest";
import { setupDb, makeUser, makeWorkspace, asUser, rid } from "./helpers";
import { withSystem } from "@/server/db/context";
import { saveClient, saveProject, updateWorkspaceExtras } from "@/server/services/workspace";
import { createManualEntry, startTimer } from "@/server/services/time";
import { enforceTimerPolicy, sweepLongTimers } from "@/server/services/alerts";

beforeAll(async () => {
  await setupDb();
});

const base = { color: "signal", billable: true, budgetCents: null, deadline: null, visibility: "workspace" as const };
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
const kinds = (userId: string) =>
  withSystem((tx) => tx.q<{ kind: string; title: string }>(`SELECT kind, title FROM notifications WHERE user_id = $1 ORDER BY created_at`, [userId]));

describe("budget alerts", () => {
  it("tells managers once at 80% and once at 100%", async () => {
    const owner = await makeUser("Owner");
    const slug = await makeWorkspace(owner.id, "Budget");
    const client = await asUser(owner.id, slug, (tx, ctx) => saveClient(tx, ctx, { name: "Acme" }));
    const project = await asUser(owner.id, slug, (tx, ctx) => saveProject(tx, ctx, { ...base, name: "Logo", clientId: client, rateCents: 10000, budgetMinutes: 600 }));
    const add = (from: number, to: number) => asUser(owner.id, slug, (tx, ctx) => createManualEntry(tx, ctx, { projectId: project, startedAt: hoursAgo(from), endedAt: hoursAgo(to), clientRequestId: rid() }));

    await add(48, 41); // 7h of 10h: nothing yet
    expect((await kinds(owner.id)).filter((n) => n.kind.startsWith("budget"))).toEqual([]);
    await add(40, 39); // 8h: 80%
    await add(38, 37.5); // 8.5h: still 80%, no repeat
    await add(36, 34); // 10.5h: over
    const alerts = (await kinds(owner.id)).filter((n) => n.kind.startsWith("budget"));
    expect(alerts.map((a) => a.kind)).toEqual(["budget_warning", "budget_over"]);
    expect(alerts[0].title).toBe("Logo is at 80% of its 10h budget");
    expect(alerts[1].title).toMatch(/^Logo has used its whole 10h budget \(105%\)$/);
  });
});

describe("long timers", () => {
  async function longTimer(autostop: number | null, startedHoursAgo: number) {
    const owner = await makeUser("Owner");
    const slug = await makeWorkspace(owner.id, "Timer");
    if (autostop) await asUser(owner.id, slug, (tx, ctx) => updateWorkspaceExtras(tx, ctx, { timerAutostopHours: autostop }));
    const { id } = await asUser(owner.id, slug, (tx, ctx) => startTimer(tx, ctx, { clientRequestId: rid() }));
    await withSystem((tx) => tx.q(`UPDATE time_entries SET started_at = now() - make_interval(hours => $2) WHERE id = $1`, [id, startedHoursAgo]));
    return { owner, slug, id };
  }

  it("nudges once after 10 hours", async () => {
    const t = await longTimer(null, 11);
    expect(await withSystem((tx) => enforceTimerPolicy(tx, t.owner.id))).toBe("nudged");
    expect(await withSystem((tx) => enforceTimerPolicy(tx, t.owner.id))).toBe("none");
    expect((await kinds(t.owner.id)).map((n) => n.kind)).toEqual(["timer_long"]);
    const e = await withSystem((tx) => tx.one<{ ended_at: Date | null }>(`SELECT ended_at FROM time_entries WHERE id = $1`, [t.id]));
    expect(e!.ended_at).toBeNull();
  });

  it("stops a timer past the workspace limit, counting exactly the limit", async () => {
    const t = await longTimer(8, 9);
    const r = await withSystem((tx) => sweepLongTimers(tx));
    expect(r.stopped).toBeGreaterThanOrEqual(1);
    const e = await withSystem((tx) =>
      tx.one<{ secs: number }>(`SELECT extract(epoch FROM ended_at - started_at)::int - paused_seconds AS secs FROM time_entries WHERE id = $1`, [t.id]),
    );
    expect(e!.secs).toBe(8 * 3600);
    expect((await kinds(t.owner.id)).map((n) => n.kind)).toEqual(["timer_autostopped"]);
  });

  it("leaves timers under the limit alone", async () => {
    const t = await longTimer(12, 9);
    expect(await withSystem((tx) => enforceTimerPolicy(tx, t.owner.id))).toBe("none");
  });
});
