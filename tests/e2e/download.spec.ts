import { expect, test } from "@playwright/test";

test("Download for Windows goes straight to the installer", async ({ page, request }) => {
  const res = await request.get("/download/windows", { maxRedirects: 0 });
  expect(res.status()).toBe(302);
  expect(res.headers()["location"]).toBe("https://github.com/ossamamehmood/Hourpath/releases/latest/download/HourPath-Setup-x64.exe");

  // Every download button on the site uses that link.
  for (const path of ["/download", "/"]) {
    await page.goto(path);
    const links = page.getByRole("link", { name: "Download for Windows" });
    expect(await links.count()).toBeGreaterThan(0);
    for (const href of await links.evaluateAll((els) => els.map((e) => e.getAttribute("href")))) expect(href).toBe("/download/windows");
  }
});
