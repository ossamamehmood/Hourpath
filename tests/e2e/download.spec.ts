import { expect, test } from "@playwright/test";

const LATEST = "https://github.com/ossamamehmood/Hourpath/releases/latest/download";

test("download buttons go straight to the newest Windows and Mac builds", async ({ page, request }) => {
  const win = await request.get("/download/windows", { maxRedirects: 0 });
  expect(win.status()).toBe(302);
  expect(win.headers()["location"]).toBe(`${LATEST}/HourPath-Setup-x64.exe`);
  const mac = await request.get("/download/mac", { maxRedirects: 0 });
  expect(mac.status()).toBe(302);
  expect(mac.headers()["location"]).toBe(`${LATEST}/HourPath-macOS.dmg`);

  await page.goto("/download");
  await expect(page.getByRole("link", { name: "Download for Windows", exact: true })).toHaveAttribute("href", "/download/windows");
  await expect(page.getByRole("link", { name: "Download for Mac", exact: true })).toHaveAttribute("href", "/download/mac");

  // The footer has one link, to this page.
  await page.goto("/");
  const footer = page.locator("footer");
  await expect(footer.getByRole("link", { name: "Download for Windows & Mac" })).toHaveAttribute("href", "/download");
  await expect(footer.getByRole("link", { name: /Windows app setup/ })).toHaveCount(0);
});
