import { expect, test } from "@playwright/test";

const stamp = Date.now().toString(36);
const owner = { name: "Grace Hopper", email: `grace-${stamp}@studio.test`, password: "compiler-cobol-1959" };
const name = `Backup ${stamp}`;

test("an owner backs up a workspace, deletes it, and restores it from the encrypted file", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(owner.name);
  await page.getByLabel("Work email").fill(owner.email);
  await page.getByLabel("Password", { exact: true }).fill(owner.password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/app\/onboarding/);
  await page.getByLabel("Workspace name").fill(name);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(/\?welcome=1/);
  const slug = new URL(page.url()).pathname.split("/")[2];

  // Download the backup from Settings.
  await page.goto(`/app/${slug}/settings`);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download backup" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.hourpath$/);
  const file = await download.path();

  // The file is unreadable outside HourPath, and the server refuses an edited copy.
  const { readFileSync } = await import("node:fs");
  const bytes = readFileSync(file);
  expect(bytes.subarray(0, 4).toString()).toBe("HPBK");
  expect(bytes.toString("latin1")).not.toContain(owner.email);
  const edited = Buffer.from(bytes);
  edited[edited.length - 5] ^= 1;
  const bad = await page.request.post("/api/me/restore", {
    headers: { origin: new URL(page.url()).origin },
    multipart: { backup: { name: "edited.hourpath", mimeType: "application/octet-stream", buffer: edited } },
  });
  expect(bad.status()).toBe(422);

  // Cross-site uploads are blocked.
  const cross = await page.request.post("/api/me/restore", {
    headers: { origin: "https://evil.example" },
    multipart: { backup: { name: "b.hourpath", mimeType: "application/octet-stream", buffer: bytes } },
  });
  expect(cross.status()).toBe(403);

  // Delete the workspace, then restore it from Account.
  await page.getByLabel(`Type "${name}" to confirm`).fill(name);
  await page.getByRole("button", { name: "Delete workspace and all its data" }).click();
  await page.waitForURL(/\/app(\/onboarding)?$/);
  await page.goto("/app/account");
  await page.getByLabel("Backup file").setInputFiles(file);
  await page.waitForURL(new RegExp(`/app/${slug}/team`));
  await expect(page.getByText(owner.email)).toBeVisible();
});
