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
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

const OUT = "docs/assets/screens";
const owner = { name: "Maya Chen", email: `maya-${Date.now().toString(36)}@northwind.test`, password: "sample-studio-2026" };
const SHARE_TOKEN = "sampleShareToken_" + randomUUID().replace(/-/g, "");
let slug = "";

const people = [
  { name: "Jonah Reyes", email: "jonah@northwind.test", role: "manager", rate: 9500 },
  { name: "Priya Nair", email: "priya@northwind.test", role: "member", rate: 8500 },
  { name: "Tomás Varga", email: "tomas@northwind.test", role: "member", rate: 8000 },
  { name: "Ines Okafor", email: "ines@northwind.test", role: "freelancer", rate: 7500 },
];

const clients = [
  { name: "Harbor & Pine", contact: "Elena Brooks" },
  { name: "Lumen Coffee Co.", contact: "Sam Whitfield" },
  { name: "Fieldnote Press", contact: "Ruth Adeyemi" },
];

// [client index, name, color, rate cents, budget hours, tasks]
const projects: [number, string, string, number, number | null, string[]][] = [
  [0, "Brand refresh", "signal", 12000, 120, ["Logo system", "Type & color", "Guidelines"]],
  [0, "Website rebuild", "sky", 11000, 220, ["Design", "Frontend build", "CMS setup", "QA"]],
  [1, "Packaging line", "amber", 10000, 80, ["Concepts", "Dielines", "Print checks"]],
  [1, "Social launch kit", "tide", 9000, 40, ["Templates", "Motion stings"]],
  [2, "Spring catalogue", "coral", 9500, 90, ["Layout", "Photo edit", "Proofing"]],
];

const notes = [
  "Review round with client",
  "Iterations after feedback",
  "Prep files for handoff",
  "Working session",
  "Detailing and polish",
  "Internal critique",
  "Build out remaining pages",
  "Fix review comments",
];

async function signUpAndCreateWorkspace(page: Page) {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(owner.name);
  await page.getByLabel("Work email").fill(owner.email);
  await page.getByLabel("Password", { exact: true }).fill(owner.password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/app\/onboarding/);
  await page.getByLabel("Workspace name").fill("Northwind Studio");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(/\/app\/northwind-studio/);
  slug = new URL(page.url()).pathname.split("/")[2];
}

async function seed() {
  const sql = postgres(process.env.SEED_DATABASE_URL!, { prepare: false, onnotice: () => {} });
  try {
    const [ws] = await sql`SELECT id, owner_id FROM workspaces WHERE slug = ${slug}`;
    await sql`UPDATE workspaces SET timezone = 'Europe/London', default_rate_cents = 9000 WHERE id = ${ws.id}`;
    await sql`UPDATE users SET timezone = 'Europe/London', email_verified_at = now() WHERE id = ${ws.owner_id}`;
    await sql`UPDATE memberships SET rate_cents = 11000 WHERE workspace_id = ${ws.id} AND user_id = ${ws.owner_id}`;

    const team = [{ id: ws.owner_id as string, rate: 11000 }];
    for (const p of people) {
      const [u] = await sql`
        INSERT INTO users (email, name, timezone, email_verified_at) VALUES (${p.email}, ${p.name}, 'Europe/London', now())
        ON CONFLICT (email) DO UPDATE SET name = excluded.name RETURNING id`;
      await sql`INSERT INTO memberships (workspace_id, user_id, role, rate_cents) VALUES (${ws.id}, ${u.id}, ${p.role}, ${p.rate})`;
      team.push({ id: u.id, rate: p.rate });
    }

    const clientIds: string[] = [];
    for (const c of clients) {
      const [row] = await sql`INSERT INTO clients (workspace_id, name, contact_name) VALUES (${ws.id}, ${c.name}, ${c.contact}) RETURNING id`;
      clientIds.push(row.id);
    }

    const projectRows: { id: string; rate: number; tasks: string[] }[] = [];
    for (const [ci, name, color, rate, budgetH, taskNames] of projects) {
      const [row] = await sql`
        INSERT INTO projects (workspace_id, client_id, name, color, rate_cents, budget_minutes, deadline)
        VALUES (${ws.id}, ${clientIds[ci]}, ${name}, ${color}, ${rate}, ${budgetH ? budgetH * 60 : null}, now()::date + 30)
        RETURNING id`;
      const taskIds: string[] = [];
      for (const t of taskNames) {
        const [task] = await sql`INSERT INTO tasks (workspace_id, project_id, name) VALUES (${ws.id}, ${row.id}, ${t}) RETURNING id`;
        taskIds.push(task.id);
      }
      projectRows.push({ id: row.id, rate, tasks: taskIds });
    }
    // An internal, non-billable project with no client.
    const [internal] = await sql`
      INSERT INTO projects (workspace_id, name, color, billable) VALUES (${ws.id}, 'Studio operations', 'plum', false) RETURNING id`;

    // Deterministic pseudo-random so screenshots are stable between runs.
    let s = 42;
    const rand = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    for (let back = 13; back >= 0; back--) {
      const day = new Date(today.getTime() - back * 86400000);
      const dow = day.getUTCDay();
      if (dow === 0 || dow === 6) continue;
      for (const [pi, member] of team.entries()) {
        let cursor = 9 * 60 + Math.floor(rand() * 40);
        const blocks = 2 + Math.floor(rand() * 3);
        for (let b = 0; b < blocks; b++) {
          const isInternal = rand() < 0.1;
          const proj = projectRows[(pi + b + Math.floor(rand() * 3)) % projectRows.length];
          const len = 50 + Math.floor(rand() * 130);
          const start = new Date(day.getTime() + cursor * 60000);
          const end = new Date(start.getTime() + len * 60000);
          // Leave today's latest slot open for the owner's running timer.
          if (back === 0 && end.getTime() > Date.now() - 20 * 60000) break;
          await sql`
            INSERT INTO time_entries (workspace_id, user_id, project_id, task_id, description, billable, rate_cents,
                                      started_at, ended_at, source, client_request_id, created_by)
            VALUES (${ws.id}, ${member.id}, ${isInternal ? internal.id : proj.id},
                    ${isInternal ? null : proj.tasks[Math.floor(rand() * proj.tasks.length)]},
                    ${isInternal ? "Studio admin" : notes[Math.floor(rand() * notes.length)]}, ${!isInternal},
                    ${isInternal ? null : member.rate}, ${start}, ${end}, ${rand() < 0.8 ? "timer" : "manual"},
                    ${randomUUID()}, ${member.id})`;
          cursor += len + 10 + Math.floor(rand() * 30);
        }
      }
    }

    // The owner has a timer running right now.
    await sql`
      INSERT INTO time_entries (workspace_id, user_id, project_id, task_id, description, billable, rate_cents,
                                started_at, source, client_request_id, created_by)
      VALUES (${ws.id}, ${ws.owner_id}, ${projectRows[1].id}, ${projectRows[1].tasks[1]}, 'Pricing page build', true, 11000,
              now() - interval '47 minutes 12 seconds', 'timer', ${randomUUID()}, ${ws.owner_id})`;

    // A client share link for Harbor & Pine, this month.
    await sql`
      INSERT INTO share_links (workspace_id, title, token_hash, token_hint, client_id, date_from, date_to,
                               show_members, show_descriptions, show_amounts, created_by)
      VALUES (${ws.id}, 'Harbor & Pine: progress report', ${createHash("sha256").update(SHARE_TOKEN).digest("hex")},
              ${SHARE_TOKEN.slice(-4)}, ${clientIds[0]}, now()::date - 13, now()::date, true, true, true, ${ws.owner_id})`;
  } finally {
    await sql.end();
  }
}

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
    await signUpAndCreateWorkspace(page);
    await seed();

    await shoot(page, "dashboard", `/app/${slug}`);
    await shoot(page, "time", `/app/${slug}/time`);
    await shoot(page, "reports", `/app/${slug}/reports?range=last_30`);
    await shoot(page, "projects", `/app/${slug}/projects`);
    await shoot(page, "timesheets", `/app/${slug}/timesheets`);
    await shoot(page, "team", `/app/${slug}/team`);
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
