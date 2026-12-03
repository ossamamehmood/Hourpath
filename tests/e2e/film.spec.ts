import { expect, test } from "@playwright/test";

test("the homepage film plays with sound after the hero", async ({ page, request }) => {
  await page.goto("/");
  const film = page.locator("#film");
  await expect(film.getByRole("link", { name: "Try HourPath" })).toHaveAttribute("href", "/signup");
  // Nothing downloads until play.
  await expect(film.locator("video")).toHaveAttribute("preload", "none");
  for (const f of ["hourpath-film.mp4", "hourpath-film-poster.jpg", "hourpath-film.vtt"]) {
    const res = await request.get(`/film/${f}`);
    expect(res.status(), f).toBe(200);
  }
  await film.getByRole("button", { name: /Play the HourPath film/ }).click();
  const video = film.locator("video");
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => ({ playing: !v.paused && v.currentTime > 0.5, muted: v.muted, controls: v.controls })), { timeout: 10_000 })
    .toEqual({ playing: true, muted: false, controls: false });
  // One control: pause, then play again.
  await film.hover();
  await film.getByRole("button", { name: "Pause the film" }).click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await film.getByRole("button", { name: "Play the film" }).click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
});
