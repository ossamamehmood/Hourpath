import { beforeAll, describe, expect, it } from "vitest";
import { setupDb } from "./helpers";
import { isRateLimited, rateLimit, SHARE_MISS_LIMIT, SHARE_MISS_WINDOW, shareMissKey } from "@/server/rate-limit";
import robots from "@/app/robots";

beforeAll(async () => {
  await setupDb();
});

describe("share link protection", () => {
  it("locks out a visitor who keeps trying links that don't exist", async () => {
    const key = shareMissKey(`scanner-${Date.now()}`);
    expect(await isRateLimited(key, SHARE_MISS_LIMIT, SHARE_MISS_WINDOW)).toBe(false);
    for (let i = 0; i < SHARE_MISS_LIMIT - 1; i++) await rateLimit(key, SHARE_MISS_LIMIT, SHARE_MISS_WINDOW);
    expect(await isRateLimited(key, SHARE_MISS_LIMIT, SHARE_MISS_WINDOW)).toBe(false);
    await rateLimit(key, SHARE_MISS_LIMIT, SHARE_MISS_WINDOW);
    expect(await isRateLimited(key, SHARE_MISS_LIMIT, SHARE_MISS_WINDOW)).toBe(true);
    // Someone else is unaffected.
    expect(await isRateLimited(shareMissKey("someone-else"), SHARE_MISS_LIMIT, SHARE_MISS_WINDOW)).toBe(false);
  });

  it("lets crawlers read share pages, so they see noindex instead of listing the bare URL", () => {
    const rules = robots().rules;
    const list = Array.isArray(rules) ? rules : [rules];
    const disallowed = list.flatMap((r) => (Array.isArray(r.disallow) ? r.disallow : r.disallow ? [r.disallow] : []));
    expect(disallowed.some((d) => d === "/r" || d.startsWith("/r/"))).toBe(false);
    expect(disallowed).toContain("/app");
    expect(disallowed).toContain("/api");
  });
});
