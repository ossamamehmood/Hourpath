import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safe-next";

describe("safeNext", () => {
  it("keeps same-site paths and blocks everything that could leave the site", () => {
    expect(safeNext("/app/acme/time?x=1#top")).toBe("/app/acme/time?x=1#top");
    for (const bad of ["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "https://evil.com", "javascript:alert(1)", "", null, undefined, "/" + "a".repeat(600)]) {
      expect(safeNext(bad as string)).toBeNull();
    }
  });
});
