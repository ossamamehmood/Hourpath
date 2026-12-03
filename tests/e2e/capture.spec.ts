import { expect, test } from "@playwright/test";

/**
 * Browser screen capture end to end, with Chrome's simulated screen share.
 * Proves a capture is taken, uploaded, and is a real image rather than a
 * black frame.
 */
test.use({
  launchOptions: {
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--auto-select-desktop-capture-source=Entire screen"],
  },
});

const stamp = Date.now().toString(36);
const user = { name: "Grace Hopper", email: `grace-${stamp}@studio.test`, password: "compiler-a0-1952" };

test("screen capture saves a real, non-blank image", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Simulated screen share is a Chrome feature");
  test.setTimeout(90_000);

  await page.goto("/signup");
  await page.getByLabel("Your name").fill(user.name);
  await page.getByLabel("Work email").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/app\/onboarding/);
  await page.getByLabel("Workspace name").fill(`Capture ${stamp}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(/\/app\/capture-[a-z0-9]+/);
  const slug = new URL(page.url()).pathname.split("/")[2];

  // Turn on the capture policy.
  await page.goto(`/app/${slug}/settings`);
  await page.getByText("Allow optional screen capture").click();
  await expect(page.getByRole("switch", { name: /Allow optional screen capture/ })).toBeChecked();
  await page.getByRole("button", { name: "Save tracking policy" }).click();
  await expect(page.getByRole("button", { name: "Save tracking policy" })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole("switch", { name: /Allow optional screen capture/ })).toBeChecked();

  // Start the timer, then share the (simulated) screen.
  await page.goto(`/app/${slug}/time`);
  const timer = page.getByRole("region", { name: "Timer" });
  await timer.getByLabel("Description").fill("Capture check");
  await timer.getByRole("button", { name: "Start timer" }).click();
  await expect(timer.getByRole("button", { name: "Stop timer" })).toBeVisible();
  await page.getByRole("button", { name: "Share screen" }).click();
  await page.getByRole("button", { name: /I understand/ }).click();
  await expect(page.getByText("Screen capture is on")).toBeVisible();

  // The first capture is taken a few seconds after sharing starts (up to
  // about 30 seconds if sharing starts right at the end of a 10-minute block).
  await expect(page.getByText(/1 saved/)).toBeVisible({ timeout: 45_000 });

  // Open it and check the pixels aren't flat black or white.
  await page.goto(`/app/${slug}/captures`);
  const img = page.locator("main img").first();
  await expect(img).toBeVisible();
  const verdict = await img.evaluate(async (el: HTMLImageElement) => {
    await el.decode();
    const c = document.createElement("canvas");
    c.width = 32;
    c.height = 18;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(el, 0, 0, 32, 18);
    const d = ctx.getImageData(0, 0, 32, 18).data;
    let sum = 0, sumSq = 0;
    for (let i = 0; i < d.length; i += 4) {
      const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      sum += y;
      sumSq += y * y;
    }
    const n = d.length / 4, mean = sum / n;
    return { width: el.naturalWidth, mean, variance: sumSq / n - mean * mean };
  });
  expect(verdict.width).toBeGreaterThan(100);
  expect(verdict.variance, `image looks blank (mean ${verdict.mean.toFixed(1)})`).toBeGreaterThan(4);
});
