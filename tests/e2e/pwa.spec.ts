import { expect, test } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
// The service worker skips localhost, so reach the same server under another name
// that Chrome treats as secure.
const HOST = `http://hp.test:${PORT}`;

test.use({
  baseURL: process.env.E2E_BASE_URL ? undefined : HOST,
  launchOptions: {
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: ["--host-resolver-rules=MAP hp.test 127.0.0.1", `--unsafely-treat-insecure-origin-as-secure=${HOST}`],
  },
});

test.skip(Boolean(process.env.E2E_BASE_URL), "Runs against the local server only");

test("installable: manifest, shortcuts and icons", async ({ playwright }) => {
  // Plain HTTP checks go to the same server by its usual name.
  const request = await playwright.request.newContext({ baseURL: `http://localhost:${PORT}` });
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
  await request.dispose();
});

test("shows the offline page when the network drops, and never caches pages", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // Let the worker take control of this page.
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    const urls: string[] = [];
    for (const k of keys) for (const r of await (await caches.open(k)).keys()) urls.push(new URL(r.url).pathname);
    return urls;
  });
  expect(cached).toContain("/offline.html");
  expect(cached.filter((u) => u.startsWith("/app") || u.startsWith("/api") || u === "/")).toEqual([]);

  await context.setOffline(true);
  await page.goto("/download").catch(() => {});
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await context.setOffline(false);
});

test("shortcuts ask you to sign in first", async ({ page }) => {
  await page.goto("/app/go/time");
  await expect(page).toHaveURL(/\/login/);
});
