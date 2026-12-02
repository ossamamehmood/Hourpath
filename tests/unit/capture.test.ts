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
