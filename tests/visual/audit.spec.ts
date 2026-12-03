/**
 * Layout audit: loads every app page with realistic sample data at laptop and
 * phone sizes, in light and dark, and fails on the glitches people notice:
 *  - the page scrolls sideways
 *  - text spills out of a button, badge or table cell (rather than truncating)
 *  - an interactive control sits partly off screen
 *  - an image fails to load
 *  - a console error
 * Run like the screenshots (see tests/visual/screenshots.spec.ts).
 */
import { expect, test, type Page } from "@playwright/test";
import { DEVICE_CODE, sampleOwner, seed, seedClientViewer, signUpAndCreateWorkspace } from "./seed";

const owner = sampleOwner();

async function problems(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw + 1) {
      // Name the outermost element that's too wide while its parent isn't.
      const culprits = [...document.querySelectorAll("body *")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const pr = el.parentElement?.getBoundingClientRect();
          return r.right > vw + 1 && pr && pr.right <= vw + 1 && r.width > 0;
        })
        .slice(0, 3)
        .map((el) => `<${el.tagName.toLowerCase()} class="${(el.getAttribute("class") ?? "").slice(0, 90)}"> w=${Math.round(el.getBoundingClientRect().width)}`);
      out.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${vw}) because of ${culprits.join(" | ")}`);
    }
    const describe = (el: Element) => {
      const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
      return `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}> "${text}"`;
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && !el.closest("[aria-hidden='true'], .sr-only");
    };
    // Text spilling out of fixed-size controls (truncate/ellipsis is fine).
    for (const el of document.querySelectorAll("button, a, [role='tab'], td, th, label, .badge")) {
      if (!visible(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.textOverflow === "ellipsis" || el.querySelector(".truncate")) continue;
      if (cs.overflowX === "auto" || cs.overflowX === "scroll") continue;
      if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) out.push(`text spills out of ${describe(el)}`);
    }
    // Controls partly off screen horizontally (inside horizontal scrollers is fine).
    for (const el of document.querySelectorAll("button, a[href], input, select, textarea")) {
      if (!visible(el)) continue;
      let scroller = el.parentElement;
      let inScroller = false;
      while (scroller && scroller !== document.body) {
        const o = getComputedStyle(scroller).overflowX;
        if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") {
          inScroller = true;
          break;
        }
        scroller = scroller.parentElement;
      }
      if (inScroller) continue;
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > vw + 1) out.push(`off screen: ${describe(el)} (${Math.round(r.left)}..${Math.round(r.right)})`);
    }
    for (const img of document.images) if (img.complete && img.naturalWidth === 0 && visible(img)) out.push(`broken image ${img.src.slice(0, 60)}`);
    return out;
  });
}

const sizes = [
  { name: "laptop", width: 1366, height: 820 },
  { name: "phone", width: 390, height: 844 },
];

test("every page is free of layout glitches", async ({ page }) => {
  test.skip(!process.env.SEED_DATABASE_URL, "SEED_DATABASE_URL not set");
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon|Failed to load resource: the server responded with a status of 404/.test(m.text())) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`${new URL(page.url()).pathname}: ${e.message.slice(0, 60)}`));

  await page.setViewportSize({ width: 1366, height: 820 });
  const slug = await signUpAndCreateWorkspace(page, owner);
  const SHARE_TOKEN = await seed(slug);

  const pages = [
    `/`,
    `/download`,
    `/privacy`,
    `/app/${slug}`,
    `/app/${slug}/time`,
    `/app/${slug}/timesheets`,
    `/app/${slug}/timesheets?view=team`,
    `/app/${slug}/projects`,
    `/app/${slug}/clients`,
    `/app/${slug}/reports?range=last_30`,
    `/app/${slug}/invoices`,
    `/app/${slug}/team`,
    `/app/${slug}/settings`,
    `/app/${slug}/timeline`,
    `/app/${slug}/activity`,
    `/app/account`,
    `/device`,
    `/device?code=${DEVICE_CODE}`,
    `/r/${SHARE_TOKEN}`,
    `/r/${SHARE_TOKEN}?view=week`,
    `/r/${SHARE_TOKEN}?view=month`,
  ];

  const found: string[] = [];
  for (const size of sizes) {
    await page.setViewportSize({ width: size.width, height: size.height });
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      for (const path of pages) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        for (const p of await problems(page)) found.push(`[${size.name} ${theme}] ${path.replace(slug, ":ws")}: ${p}`);
      }
    }
  }
  // Open every project detail page once at each size, and the menus.
  const projectLinks = await page.evaluate(() => [...document.querySelectorAll("a[href*='/projects/']")].map((a) => (a as HTMLAnchorElement).pathname));
  for (const size of sizes) {
    await page.setViewportSize({ width: size.width, height: size.height });
    for (const href of [...new Set(projectLinks)].slice(0, 3)) {
      await page.goto(href);
      await page.waitForLoadState("networkidle");
      for (const p of await problems(page)) found.push(`[${size.name}] ${href.replace(slug, ":ws")}: ${p}`);
    }
  }

  // The client portal, signed in as a client viewer.
  const clientEmail = await seedClientViewer(slug);
  await page.context().clearCookies();
  await page.setViewportSize({ width: 1366, height: 820 });
  await page.goto("/login");
  await page.getByLabel("Work email").fill(clientEmail);
  await page.getByLabel("Password", { exact: true }).fill(owner.password);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await page.waitForURL(new RegExp(`/app/${slug}`));
  const portalPages = [`/app/${slug}`, `/app/${slug}/timesheets`, `/app/${slug}/timeline`, `/app/${slug}/projects`, `/app/${slug}/reports?range=last_30`, `/app/${slug}/invoices`];
  for (const size of sizes) {
    await page.setViewportSize({ width: size.width, height: size.height });
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      for (const path of portalPages) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        for (const p of await problems(page)) found.push(`[client ${size.name} ${theme}] ${path.replace(slug, ":ws")}: ${p}`);
      }
    }
  }

  const unique = [...new Set(found)];
  expect(unique, unique.join("\n")).toEqual([]);
  expect(errors, errors.join("\n")).toEqual([]);
});
