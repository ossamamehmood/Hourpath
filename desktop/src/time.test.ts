import { describe, expect, it } from "vitest";
import { clock, elapsedSeconds, slotProgress } from "./time";
import type { Running } from "./ipc";

const run = (startedAt: string, pausedSeconds = 0, pausedAt: string | null = null): Running => ({
  id: "e1", workspaceSlug: "acme", projectId: null, projectName: null, projectColor: null, taskId: null,
  description: "", startedAt, paused: Boolean(pausedAt), pausedAt, pausedSeconds,
});

describe("timer maths", () => {
  it("formats the clock", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(309)).toBe("5:09");
    expect(clock(3909)).toBe("1:05:09");
    expect(clock(-5)).toBe("0:00");
  });
  it("uses the server clock and subtracts paused time", () => {
    const now = Date.parse("2026-12-02T10:30:00Z");
    expect(elapsedSeconds(run("2026-12-02T10:00:00Z"), now, 0)).toBe(1800);
    // The computer's clock is 2 minutes slow: the server is ahead.
    expect(elapsedSeconds(run("2026-12-02T10:00:00Z"), now, 120_000)).toBe(1920);
    expect(elapsedSeconds(run("2026-12-02T10:00:00Z", 300), now, 0)).toBe(1500);
    expect(elapsedSeconds(run("not a date"), now, 0)).toBe(0);
    // Paused at 10:20 after 60 s of an earlier pause: frozen at 19 minutes.
    expect(elapsedSeconds(run("2026-12-02T10:00:00Z", 60, "2026-12-02T10:20:00Z"), now, 0)).toBe(1140);
  });
  it("knows where we are in the 10-minute slot", () => {
    expect(slotProgress(Date.parse("2026-12-02T10:05:00Z"), 0)).toBeCloseTo(0.5);
    expect(slotProgress(Date.parse("2026-12-02T10:10:00Z"), 0)).toBe(0);
  });
});
