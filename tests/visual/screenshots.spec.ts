/**
 * Regenerates the README screenshots in docs/assets/screens.
 *
 * Every name, client and number here is fictional sample data, created only
 * for these images. Run against a local production build:
 *
 *   SEED_DATABASE_URL=postgres://postgres@127.0.0.1:5433/hp \
 *   DATABASE_URL=postgres://owner:x@127.0.0.1:5433/hp \
 *   npx playwright test -c playwright.visual.config.ts
 *
 * SEED_DATABASE_URL must be a role that bypasses RLS (seeding only).
 */
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { sampleOwner, seed, signUpAndCreateWorkspace } from "./seed";

const OUT = "docs/assets/screens";
const owner = sampleOwner();

async function shoot(page: Page, name: string, path: string, opts: { themes?: ("light" | "dark")[] } = {}) {
  for (const theme of opts.themes ?? (["light", "dark"] as const)) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.evaluate((t) => localStorage.setItem("hp-theme", t), theme);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${name}-${theme}.png`, fullPage: false });
  }
}

test.describe.serial("README screenshots", () => {
  test.skip(!process.env.SEED_DATABASE_URL, "SEED_DATABASE_URL not set");

  test("capture", async ({ page }) => {
    test.setTimeout(240_000);
    mkdirSync(OUT, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    const slug = await signUpAndCreateWorkspace(page, owner);
    const SHARE_TOKEN = await seed(slug);

    await shoot(page, "dashboard", `/app/${slug}`);
    await shoot(page, "time", `/app/${slug}/time`);
    await shoot(page, "reports", `/app/${slug}/reports?range=last_30`);
    await shoot(page, "projects", `/app/${slug}/projects`);
    await shoot(page, "timesheets", `/app/${slug}/timesheets`);
    await shoot(page, "team", `/app/${slug}/team`);
    await shoot(page, "timeline", `/app/${slug}/timeline`);
    await shoot(page, "client-report", `/r/${SHARE_TOKEN}`);

    // Marketing hero, signed out.
    await page.context().clearCookies();
    await shoot(page, "home", "/", { themes: ["light"] });

    // Mobile timer.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");
    await page.getByLabel("Work email").fill(owner.email);
    await page.getByLabel("Password", { exact: true }).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(new RegExp(`/app/${slug}`));
    await shoot(page, "mobile", `/app/${slug}`);
    await expect(page.getByRole("region", { name: "Timer" })).toBeVisible();
  });
});
