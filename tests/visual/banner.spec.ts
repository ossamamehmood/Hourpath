/** Renders the README banner (tests/visual/banner.html) in light and dark. */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "@playwright/test";

test.use({ deviceScaleFactor: 2 });

test("banner", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  const url = pathToFileURL(resolve("tests/visual/banner.html")).href;
  for (const theme of ["light", "dark"]) {
    await page.goto(`${url}?theme=${theme}`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: `docs/assets/banner-${theme}.png` });
  }
});
