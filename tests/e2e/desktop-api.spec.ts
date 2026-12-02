import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * Contract test for the desktop app API (/api/v1), against the real server.
 * Covers both sign-in paths, the /device approval page, the timer, tracking
 * policy enforcement, screenshot upload and revoking from Account.
 */

const stamp = Date.now().toString(36);
const person = { name: "Grace Hopper", email: `grace-${stamp}@studio.test`, password: "compiler-cobol-1959" };
let slug = "";
let token = "";

const auth = (t = token) => ({ authorization: `Bearer ${t}`, "x-hourpath-version": "1.0.0-test" });
const uuid = () => crypto.randomUUID();

// Enough of a WebP header for the server's magic-byte check.
function fakeWebp(size = 2048) {
  const b = Buffer.alloc(size, 7);
  b.write("RIFF", 0);
  b.writeUInt32LE(size - 8, 4);
  b.write("WEBPVP8 ", 8);
  return b;
}

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(person.email);
  await page.getByLabel("Password", { exact: true }).fill(person.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/app\//);
}

async function me(request: APIRequestContext, t = token) {
  return request.get("/api/v1/me", { headers: auth(t) });
}

test.describe.serial("desktop app API", () => {
  test("setup: an account with a workspace", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Your name").fill(person.name);
    await page.getByLabel("Work email").fill(person.email);
    await page.getByLabel("Password", { exact: true }).fill(person.password);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL(/\/app\/onboarding/);
    await page.getByLabel("Workspace name").fill(`Harbor ${stamp}`);
    await page.getByRole("button", { name: "Create workspace" }).click();
    await page.waitForURL(/\/app\/harbor-[a-z0-9]+/);
    slug = new URL(page.url()).pathname.split("/")[2];
  });

  test("anonymous and bad tokens get 401, and no CORS is offered", async ({ request }) => {
    expect((await request.get("/api/v1")).status()).toBe(200);
    expect((await request.get("/api/v1/me")).status()).toBe(401);
    expect((await request.get("/api/v1/me", { headers: { authorization: "Bearer hpd_" + "x".repeat(43) } })).status()).toBe(401);
    const res = await request.get("/api/v1/me", { headers: { origin: "https://evil.example" } });
    expect(res.headers()["access-control-allow-origin"]).toBeUndefined();
    // A browser session cookie is not enough: the API only takes bearer tokens.
    expect((await request.post(`/api/v1/w/${slug}/timer`, { data: { action: "stop" } })).status()).toBe(401);
  });

  test("password sign-in: wrong password is refused, right one returns a token", async ({ request }) => {
    const bad = await request.post("/api/v1/auth/login", {
      data: { email: person.email, password: "wrong-wrong-wrong", deviceName: "Test PC", platform: "windows" },
    });
    expect(bad.status()).toBe(401);
    expect((await bad.json()).error.code).toBe("bad_credentials");
    const res = await request.post("/api/v1/auth/login", {
      data: { email: person.email.toUpperCase(), password: person.password, deviceName: "Test PC", platform: "windows", appVersion: "1.0.0" },
    });
    expect(res.status()).toBe(201);
    token = (await res.json()).token;
    expect(token).toMatch(/^hpd_/);
    const body = await (await me(request)).json();
    expect(body.user.email).toBe(person.email);
    expect(body.workspaces).toHaveLength(1);
    expect(body.workspaces[0]).toMatchObject({ slug, canTrack: true, policy: { screenshots: false, activity: false, apps: false } });
    expect(body.running).toBeNull();
  });

  test("browser approval: the /device page signs a second app in", async ({ page, request }) => {
    const start = await request.post("/api/v1/auth/device", { data: { deviceName: "Laptop", platform: "windows" } });
    expect(start.status()).toBe(201);
    const code = await start.json();
    expect(code.verificationUriComplete).toContain("/device?code=");
    expect((await request.post("/api/v1/auth/device/token", { data: { deviceCode: code.deviceCode } })).status()).toBe(202);

    // Not signed in yet: the page sends the person to sign in, then back.
    await page.goto(new URL(code.verificationUriComplete).pathname + new URL(code.verificationUriComplete).search);
    await page.waitForURL(/\/login\?next=/);
    await page.getByLabel("Work email").fill(person.email);
    await page.getByLabel("Password", { exact: true }).fill(person.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(/\/device\?code=/);
    await expect(page.getByRole("heading", { name: "Sign in this device?" })).toBeVisible();
    await expect(page.getByText("Laptop", { exact: true })).toBeVisible();
    await expect(page.getByText(code.userCode)).toBeVisible();
    await page.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("heading", { name: "You're signed in" })).toBeVisible();

    const done = await request.post("/api/v1/auth/device/token", { data: { deviceCode: code.deviceCode } });
    expect(done.status()).toBe(201);
    const second = (await done.json()).token as string;
    expect((await me(request, second)).status()).toBe(200);
    // Spent: polling again can't mint another token.
    expect((await request.post("/api/v1/auth/device/token", { data: { deviceCode: code.deviceCode } })).status()).toBe(410);

    // An old code typed by hand shows the expired message.
    await page.goto(`/device?code=${code.userCode}`);
    await expect(page.locator("main").getByRole("alert")).toContainText("expired");
  });

  test("timer: start (idempotent), switch, stop", async ({ request }) => {
    const projects = await (await request.get(`/api/v1/w/${slug}/projects`, { headers: auth() })).json();
    expect(Array.isArray(projects.projects)).toBe(true);
    const id = uuid();
    const a = await request.post(`/api/v1/w/${slug}/timer`, { headers: auth(), data: { action: "start", description: "Desktop work", clientRequestId: id } });
    expect(a.status()).toBe(201);
    const again = await request.post(`/api/v1/w/${slug}/timer`, { headers: auth(), data: { action: "start", description: "Desktop work", clientRequestId: id } });
    expect((await again.json()).duplicate).toBe(true);
    const clash = await request.post(`/api/v1/w/${slug}/timer`, { headers: auth(), data: { action: "start", clientRequestId: uuid() } });
    expect(clash.status()).toBe(409);
    const sw = await request.post(`/api/v1/w/${slug}/timer`, { headers: auth(), data: { action: "start", description: "Calls", clientRequestId: uuid(), switch: true } });
    expect(sw.status()).toBe(201);
    const running = (await (await me(request)).json()).running;
    expect(running).toMatchObject({ workspaceSlug: slug, description: "Calls", paused: false });
    expect((await request.post(`/api/v1/w/${slug}/timer`, { headers: auth(), data: { action: "bogus" } })).status()).toBe(400);
  });

  test("tracking policy is enforced on the server", async ({ request, page }) => {
    const slot = new Date(Math.floor(Date.now() / 600_000) * 600_000).toISOString();
    const slots = [{ slotStart: slot, activeSeconds: 10, keyboard: 5, mouse: 9, apps: [{ name: "Figma", seconds: 10 }] }];
    // Off by default: nothing is stored.
    const off = await request.post(`/api/v1/w/${slug}/activity`, { headers: auth(), data: { slots } });
    expect(await off.json()).toEqual({ accepted: 0, skipped: 1 });
    const shot = () =>
      request.post(`/api/v1/w/${slug}/screenshots`, {
        headers: auth(),
        multipart: { image: { name: "s.webp", mimeType: "image/webp", buffer: fakeWebp() }, width: "1920", height: "1080", screenIndex: "0" },
      });
    expect((await shot()).status()).toBe(403);

    // The owner switches tracking on in Settings.
    await signIn(page);
    await page.goto(`/app/${slug}/settings`);
    for (const label of ["Allow optional screen capture", "Record activity levels", "Record which apps are used"]) {
      const sw = page.getByLabel(label);
      if (!(await sw.isChecked())) await page.getByText(label, { exact: true }).click();
      await expect(sw).toBeChecked();
    }
    await page.getByRole("button", { name: "Save tracking policy" }).click();
    await expect(page.getByText(/saved|updated/i).first()).toBeVisible();

    const policy = (await (await me(request)).json()).workspaces[0].policy;
    expect(policy).toMatchObject({ screenshots: true, activity: true, apps: true, windowTitles: false });
    const on = await request.post(`/api/v1/w/${slug}/activity`, { headers: auth(), data: { slots } });
    expect(await on.json()).toEqual({ accepted: 1, skipped: 0 });
    const up = await shot();
    expect(up.status()).toBe(201);
    expect((await shot()).status()).toBe(409); // one per screen per interval
    const bad = await request.post(`/api/v1/w/${slug}/screenshots`, {
      headers: auth(),
      multipart: { image: { name: "x.png", mimeType: "image/webp", buffer: Buffer.from("<svg>not an image</svg>") }, width: "100", height: "100" },
    });
    expect(bad.status()).toBe(415);
  });

  test("stop, then signing the app out from Account revokes its token", async ({ request, page }) => {
    const stop = await request.post(`/api/v1/w/${slug}/timer`, { headers: auth(), data: { action: "stop" } });
    expect((await stop.json()).stopped).toBe(true);
    await signIn(page);
    await page.goto("/app/account");
    const list = page.getByRole("list", { name: "Signed-in desktop apps" });
    await expect(list.getByText("Test PC")).toBeVisible();
    await expect(list.getByText("Laptop")).toBeVisible();
    await list.getByRole("button", { name: "Sign out Test PC" }).click();
    await expect(page.getByText("Signed out Test PC.")).toBeVisible();
    await expect(list.getByText("Test PC")).toHaveCount(0);
    expect((await me(request)).status()).toBe(401);
  });
});
