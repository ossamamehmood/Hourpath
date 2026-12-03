import { expect, test } from "@playwright/test";

// Installability and the offline fallback. The app doesn't register its
// service worker on localhost (so local development isn't affected); these
// tests register the same /sw.js themselves, which localhost allows.

test("installable: manifest, shortcuts and icons", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ name: "HourPath", display: "standalone", start_url: expect.stringMatching(/^\/app/) });
  expect(m.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  expect(m.shortcuts.map((s: { url: string }) => s.url)).toEqual(["/app/go/time", "/app/go/timesheets", "/app/go/timeline", "/app/go/invoices"]);
  for (const icon of [...m.icons, ...m.shortcuts.flatMap((s: { icons: { src: string }[] }) => s.icons)]) {
    expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
  }
  const sw = await request.get("/sw.js");
  expect(sw.headers()["cache-control"]).toContain("no-cache");
});

test("shows the offline page when the network drops, and never caches pages", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
  });
  // Let the worker take control of this page.
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.goto("/download");

  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) urls.push(new URL(r.url).pathname);
    return urls;
  });
  expect(cached).toContain("/offline.html");
  expect(cached.filter((u) => u.startsWith("/app") || u.startsWith("/api") || u === "/" || u === "/download")).toEqual([]);

  await context.setOffline(true);
  await page.goto("/download").catch(() => {});
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  // Back online, the offline page reloads itself into the real page.
  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeHidden();
});

test("shortcuts ask you to sign in first", async ({ page }) => {
  await page.goto("/app/go/time");
  await expect(page).toHaveURL(/\/login/);
});
