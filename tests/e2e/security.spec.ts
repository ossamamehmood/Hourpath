import { expect, test } from "@playwright/test";

test.describe("security baseline", () => {
  test("every page ships the security headers", async ({ request }) => {
    for (const path of ["/", "/login", "/signup"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      const h = res.headers();
      expect(h["content-security-policy"], path).toContain("frame-ancestors 'none'");
      expect(h["content-security-policy"], path).toContain("object-src 'none'");
      expect(h["x-frame-options"], path).toBe("DENY");
      expect(h["x-content-type-options"], path).toBe("nosniff");
      expect(h["cross-origin-opener-policy"], path).toBe("same-origin");
      expect(h["x-powered-by"], path).toBeUndefined();
    }
  });

  test("cron endpoint rejects callers without the secret", async ({ request }) => {
    expect((await request.get("/api/cron/retention")).status()).toBe(401);
    const res = await request.get("/api/cron/retention", { headers: { authorization: "Bearer wrong" } });
    expect(res.status()).toBe(401);
  });

  test("workspace APIs refuse anonymous and cross-site requests", async ({ request }) => {
    expect((await request.get("/api/w/anything/export?format=csv")).status()).toBe(401);
    const res = await request.post("/api/w/anything/captures", { headers: { origin: "https://evil.example" } });
    expect(res.status()).toBe(403);
  });

  test("unknown share links reveal nothing and are not indexed", async ({ request }) => {
    const res = await request.get("/r/this-token-does-not-exist-at-all-123");
    expect(res.headers()["x-robots-tag"]).toContain("noindex");
    const body = await res.text();
    expect(body).not.toContain("Total");
  });

  test("health endpoint exposes no connection details", async ({ request }) => {
    const body = await (await request.get("/api/health")).text();
    expect(body).not.toMatch(/postgres|password|neon\.tech|@/i);
  });
});
