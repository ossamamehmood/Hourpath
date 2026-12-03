import { describe, expect, it } from "vitest";
import { isBlankPixels } from "@/lib/capture-engine";

function pixels(fill: (i: number) => [number, number, number]) {
  const d = new Uint8ClampedArray(32 * 18 * 4);
  for (let i = 0; i < 32 * 18; i++) {
    const [r, g, b] = fill(i);
    d.set([r, g, b, 255], i * 4);
  }
  return d;
}

describe("blank frame detection", () => {
  it("flags a black frame", () => expect(isBlankPixels(pixels(() => [0, 0, 0]))).toBe(true));
  it("flags a near-black frame with sensor noise", () => expect(isBlankPixels(pixels((i) => [i % 3, i % 2, 1]))).toBe(true));
  it("flags a plain white frame", () => expect(isBlankPixels(pixels(() => [255, 255, 255]))).toBe(true));
  it("keeps a dark-mode app screen", () =>
    expect(isBlankPixels(pixels((i) => (i % 9 === 0 ? [230, 230, 225] : [12, 12, 10])))).toBe(false));
  it("keeps a flat mid-grey screen (a real, if dull, picture)", () => expect(isBlankPixels(pixels(() => [128, 128, 128]))).toBe(false));
});

describe("capture timing", () => {
  const W = 600_000; // 10 minutes
  const at = (h: number, m: number, s = 0) => Date.UTC(2026, 11, 2, h, m, s);
  it("picks one moment inside each 10-minute window, clear of the edges", async () => {
    const { pickInWindow } = await import("@/lib/capture-engine");
    for (let i = 0; i < 500; i++) {
      const r = Math.random();
      const t = pickInWindow(at(9, 0), W, r);
      expect(t).toBeGreaterThanOrEqual(at(9, 0, 20));
      expect(t).toBeLessThanOrEqual(at(9, 9, 40));
      // The following window always gets its own capture.
      const next = pickInWindow(Math.floor(t / W) * W + W, W, Math.random());
      expect(Math.floor(next / W)).toBe(Math.floor(t / W) + 1);
    }
  });
  it("starts in the current window if there is room, otherwise the next", async () => {
    const { pickInWindow } = await import("@/lib/capture-engine");
    const t = pickInWindow(at(9, 3), W, 0);
    expect(t).toBe(at(9, 3, 2));
    const late = pickInWindow(at(9, 9, 50), W, 0);
    expect(late).toBe(at(9, 10, 20));
  });
});
