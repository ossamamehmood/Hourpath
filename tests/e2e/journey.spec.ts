import { expect, test, type Page } from "@playwright/test";

const stamp = Date.now().toString(36);
const owner = { name: "Ada Lovelace", email: `ada-${stamp}@studio.test`, password: "analytical-engine-1843" };
let slug = "";

async function signUp(page: Page, u: typeof owner) {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(u.name);
  await page.getByLabel("Work email").fill(u.email);
  await page.getByLabel("Password", { exact: true }).fill(u.password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
}

// Fail on any Content Security Policy violation, so the CSP is proven
// against every screen this journey touches.
const cspViolations: string[] = [];
test.beforeEach(({ page }) => {
  page.on("console", (m) => {
    if (/Content Security Policy|violates the following/i.test(m.text())) cspViolations.push(m.text());
  });
});
test.afterEach(() => {
  expect(cspViolations, "CSP violations").toEqual([]);
});

test.describe.serial("agency journey", () => {
  test("sign up, create a workspace, land on the dashboard", async ({ page }) => {
    await signUp(page, owner);
    await page.waitForURL(/\/app\/onboarding/);
    await page.getByLabel("Workspace name").fill(`Northwind ${stamp}`);
    await page.getByRole("button", { name: "Create workspace" }).click();
    await page.waitForURL(/\/app\/northwind-[a-z0-9]+\?welcome=1/);
    slug = new URL(page.url()).pathname.split("/")[2];
    await expect(page.getByRole("heading", { level: 1 })).toContainText("is ready");
    await expect(page.getByRole("region", { name: "Timer" })).toBeVisible();
  });

  test("rejects bad sign-in and protects app pages", async ({ page }) => {
    await page.goto(`/app/${slug}`);
    await page.waitForURL(/\/login/);
    await page.getByLabel("Work email").fill(owner.email);
    await page.getByLabel("Password", { exact: true }).fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("main").getByRole("alert")).toContainText("don't match");
    await page.getByLabel("Password", { exact: true }).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(new RegExp(`/app/${slug}`));
  });

  test("client, project, timer, manual entry, report, export, share link", async ({ page, context }) => {
    await page.goto("/login");
    await page.getByLabel("Work email").fill(owner.email);
    await page.getByLabel("Password", { exact: true }).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(new RegExp(`/app/${slug}`));

    // Client
    await page.goto(`/app/${slug}/clients?new=1`);
    await page.getByLabel("Client name").fill("Acme Corp");
    await page.getByRole("button", { name: "Add client" }).click();
    await page.waitForURL(/\/clients\/[0-9a-f-]{36}/);
    await expect(page.getByRole("heading", { name: "Acme Corp" })).toBeVisible();

    // Project with a budget and a rate
    await page.goto(`/app/${slug}/projects?new=1`);
    await page.getByLabel("Project name").fill("Website redesign");
    await page.getByLabel("Client").selectOption({ label: "Acme Corp" });
    await page.getByLabel(/Hourly rate/).fill("120");
    await page.getByRole("radio", { name: "Hours" }).click();
    await page.getByLabel("Budget in hours").fill("40");
    await page.getByRole("button", { name: "Create project" }).click();
    await page.waitForURL(/\/projects\/[0-9a-f-]{36}/);
    await expect(page.getByRole("heading", { name: "Website redesign" })).toBeVisible();

    // Timer: start, survives a reload, pause, resume, stop
    await page.goto(`/app/${slug}/time`);
    const timer = page.getByRole("region", { name: "Timer" });
    await timer.getByLabel("Description").fill("Homepage wireframes");
    await timer.getByRole("button", { name: /No project/ }).click();
    // The list opens above the page, fully on screen, not clipped by the timer card.
    await expect(page.getByRole("option", { name: /Website redesign/ })).toBeInViewport({ ratio: 1 });
    await page.getByRole("option", { name: /Website redesign/ }).click();
    await timer.getByRole("button", { name: "Start timer" }).click();
    await expect(timer.getByRole("button", { name: "Stop timer" })).toBeVisible();
    await page.waitForTimeout(2500);
    await page.reload();
    await expect(page.getByRole("region", { name: "Timer" }).getByRole("button", { name: "Stop timer" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Timer" }).getByLabel("Description")).toHaveValue("Homepage wireframes");
    await page.getByRole("button", { name: "Pause timer" }).click();
    await expect(page.getByRole("button", { name: "Resume timer" })).toBeVisible();
    await page.getByRole("button", { name: "Resume timer" }).click();
    await expect(page.getByRole("button", { name: "Pause timer" })).toBeVisible();
    await page.getByRole("region", { name: "Timer" }).getByRole("button", { name: "Stop timer" }).click();
    await expect(page.getByRole("region", { name: "Timer" }).getByRole("button", { name: "Start timer" })).toBeVisible();
    await expect(page.getByText("Homepage wireframes")).toBeVisible();

    // Manual entry yesterday 09:00-11:30, then an overlapping one is refused
    const y = new Date(Date.now() - 864e5);
    const day = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
    const addTime = async (start: string, end: string, desc: string) => {
      await page.getByRole("button", { name: "Add time" }).first().click();
      const dlg = page.getByRole("dialog");
      await dlg.getByLabel("What did you work on?").fill(desc);
      await dlg.getByRole("button", { name: /No project/ }).click();
      await page.getByRole("option", { name: /Website redesign/ }).click();
      await dlg.getByLabel("Date").fill(day);
      await dlg.getByLabel("Start").fill(start);
      await dlg.getByLabel("End").fill(end);
      await dlg.getByRole("button", { name: "Add time" }).click();
    };
    await page.goto(`/app/${slug}/time?week=${day}`);
    await addTime("09:00", "11:30", "Client workshop");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page.getByText("Client workshop")).toBeVisible();
    await addTime("10:00", "12:00", "Overlapping entry");
    await expect(page.getByRole("dialog").getByRole("alert").first()).toContainText("overlaps another entry");
    await page.keyboard.press("Escape");

    // Report shows the billable total and amount (2.5h x $120 = $300 + timer seconds)
    await page.goto(`/app/${slug}/reports?range=last_30`);
    await expect(page.getByRole("table").getByText("Website redesign")).toBeVisible();
    await expect(page.getByRole("table").getByText(/\$300/).first()).toBeVisible();

    // CSV export
    const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "CSV" }).click()]);
    expect(csv.suggestedFilename()).toMatch(/\.csv$/);
    // PDF export
    const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "PDF" }).click()]);
    expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);

    // Share link with a password, opened in a signed-out context
    await page.getByRole("button", { name: "New link" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.getByLabel("Title").fill("Acme monthly report");
    await dlg.getByLabel("Client", { exact: true }).selectOption({ label: "Acme Corp" });
    await dlg.getByLabel(/^Password/).fill("acme-secret");
    await dlg.getByRole("button", { name: "Create link" }).click();
    const url = await dlg.getByLabel("Share link").inputValue();
    expect(url).toMatch(/\/r\/[A-Za-z0-9_-]{40,}/);

    const guest = await context.browser()!.newContext();
    const g = await guest.newPage();
    await g.goto(url);
    await expect(g.getByRole("heading", { name: "Acme monthly report" })).toBeVisible();
    await g.getByLabel("Password", { exact: true }).fill("wrong");
    await g.getByRole("button", { name: "View report" }).click();
    await expect(g.locator("main").getByRole("alert")).toContainText("isn't right");
    await g.getByLabel("Password", { exact: true }).fill("acme-secret");
    await g.getByRole("button", { name: "View report" }).click();
    // Opens on Day by day: the latest day's 10-minute blocks.
    await expect(g.getByRole("link", { name: "Day by day" })).toHaveAttribute("aria-current", "page");
    await expect(g.getByRole("heading", { name: "Work log" })).toBeVisible();
    await expect(g.getByText(/ to .*(AM|PM)/).first()).toBeVisible();
    await g.getByRole("link", { name: "By week" }).click();
    await expect(g.getByText("Client workshop")).toBeVisible();
    const robots = (await g.request.get(url)).headers()["x-robots-tag"];
    expect(robots).toContain("noindex");

    // Edit what the link shows, without a new address.
    await dlg.getByRole("button", { name: "Done" }).click();
    await page.getByRole("button", { name: "Edit what Acme monthly report shows" }).click();
    const edit = page.getByRole("dialog");
    await edit.getByText("Show apps used", { exact: true }).click();
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(/^Saved\. The client sees the change/)).toBeVisible();
    await expect(page.getByText(/shows .*apps/)).toBeVisible();
    await g.goto(url);
    await expect(g.getByRole("heading", { name: "Work log" })).toBeVisible();

    // Copy the same link again later from the list.
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copy the link to Acme monthly report" }).click();
    await expect(page.getByRole("button", { name: "Copy the link to Acme monthly report" })).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);

    // An all-time link: no dates to pick, and it says so.
    await page.getByRole("button", { name: "New link" }).click();
    const allDlg = page.getByRole("dialog");
    await allDlg.getByLabel("Title").fill("Acme, everything");
    await allDlg.getByLabel("Client", { exact: true }).selectOption({ label: "Acme Corp" });
    await allDlg.getByRole("radio", { name: "All time" }).click();
    await expect(allDlg.getByLabel("From")).toHaveCount(0);
    await allDlg.getByRole("button", { name: "Create link" }).click();
    const allUrl = await allDlg.getByLabel("Share link").inputValue();
    await allDlg.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(/Acme Corp · All time/)).toBeVisible();
    await g.goto(allUrl);
    await expect(g.getByText(/^All time, .* to today/)).toBeVisible();
    await guest.close();
  });

  test("timeline shows 10-minute slots and deletes one", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Work email").fill(owner.email);
    await page.getByLabel("Password", { exact: true }).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(new RegExp(`/app/${slug}`));

    // Yesterday 09:00-11:30 was added in the previous test: 15 slots.
    const y = new Date(Date.now() - 864e5);
    const day = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
    await page.getByRole("link", { name: "Timeline" }).click();
    await page.waitForURL(/\/timeline/);
    await page.goto(`/app/${slug}/timeline?date=${day}`);
    await expect(page.getByText("2h 30m", { exact: true })).toBeVisible();
    const deleteButtons = page.getByRole("button", { name: /^Delete / });
    await expect(deleteButtons).toHaveCount(15);

    // Delete 9:10 to 9:20.
    await page.getByRole("button", { name: "Delete 9:10 AM to 9:20 AM" }).click();
    const dlg = page.getByRole("dialog", { name: "Delete this slot?" });
    await expect(dlg).toBeVisible();
    await dlg.getByRole("button", { name: "Delete slot" }).click();
    await expect(page.getByText("Removed 10 min")).toBeVisible();
    await expect(page.getByText("2h 20m", { exact: true })).toBeVisible();
    await expect(deleteButtons).toHaveCount(14);

    // The entry was split around the deleted slot.
    await page.goto(`/app/${slug}/time?week=${day}`);
    await expect(page.getByText("Client workshop")).toHaveCount(2);
  });
});
