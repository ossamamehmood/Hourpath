/**
 * Seeds a fictional studio (Northwind Studio) for the README screenshots and
 * the UI audit. Every name, client and number here is sample data.
 * SEED_DATABASE_URL must be a role that bypasses RLS (seeding only).
 */
import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import postgres from "postgres";


export type Owner = { name: string; email: string; password: string };

export function sampleOwner(): Owner {
  return { name: "Maya Chen", email: `maya-${Date.now().toString(36)}@northwind.test`, password: "sample-studio-2026" };
}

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

export async function signUpAndCreateWorkspace(page: Page, owner: Owner): Promise<string> {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(owner.name);
  await page.getByLabel("Work email").fill(owner.email);
  await page.getByLabel("Password", { exact: true }).fill(owner.password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/app\/onboarding/);
  await page.getByLabel("Workspace name").fill("Northwind Studio");
  // A unique address, so several runs can share one database.
  const slug = `northwind-studio-${Date.now().toString(36)}`;
  await page.getByLabel("Workspace URL").fill(slug);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.waitForURL(new RegExp(`/app/${slug}`));
  await expect(page.getByRole("region", { name: "Timer" })).toBeVisible();
  return slug;
}

/** Seeds the workspace and returns the token of its sample client link. */
/** A fixed, readable code for the /device approval screen. */
export const DEVICE_CODE = "HPDX-4K7M";

export async function seed(slug: string): Promise<string> {
  const SHARE_TOKEN = "sampleShareToken_" + randomUUID().replace(/-/g, "");
  const sql = postgres(process.env.SEED_DATABASE_URL!, { prepare: false, onnotice: () => {} });
  try {
    const [ws] = await sql`SELECT id, owner_id FROM workspaces WHERE slug = ${slug}`;
    await sql`UPDATE workspaces SET timezone = 'Europe/London', default_rate_cents = 9000 WHERE id = ${ws.id}`;
    await sql`UPDATE users SET timezone = 'Europe/London', email_verified_at = now() WHERE id = ${ws.owner_id}`;
    await sql`UPDATE memberships SET rate_cents = 11000 WHERE workspace_id = ${ws.id} AND user_id = ${ws.owner_id}`;

    const team = [{ id: ws.owner_id as string, rate: 11000 }];
    for (const p of people) {
      const [u] = await sql`
        INSERT INTO users (email, name, timezone, email_verified_at) VALUES (${p.email.replace("@", `+${slug.slice(-6)}@`)}, ${p.name}, 'Europe/London', now())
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
          // Leave room for the owner's running timer, which started 47 minutes ago.
          if (back === 0 && end.getTime() > Date.now() - 50 * 60000) break;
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

    // Activity levels and app usage per 10-minute slot, as the desktop app
    // would record them. Deterministic per person and slot.
    await sql`UPDATE workspaces SET track_activity = true, track_apps = true WHERE id = ${ws.id}`;
    await sql`
      INSERT INTO activity_slots (workspace_id, user_id, slot_start, source, active_seconds, keyboard_events, mouse_events, activity_pct)
      SELECT DISTINCT ON (e.user_id, g.slot) e.workspace_id, e.user_id, g.slot, 'desktop',
             380 + abs(hashtext(e.user_id::text || g.slot::text)) % 200,
             300 + abs(hashtext(g.slot::text || e.user_id::text)) % 900,
             200 + abs(hashtext(e.user_id::text || 'm' || g.slot::text)) % 700,
             38 + abs(hashtext(e.user_id::text || g.slot::text)) % 55
        FROM time_entries e
        CROSS JOIN LATERAL generate_series(to_timestamp(floor(extract(epoch FROM e.started_at) / 600) * 600),
                                           coalesce(e.ended_at, now()) - interval '1 second', interval '10 minutes') AS g(slot)
       WHERE e.workspace_id = ${ws.id} AND e.deleted_at IS NULL`;
    await sql`
      INSERT INTO app_usage (workspace_id, user_id, slot_start, app_name, seconds)
      SELECT a.workspace_id, a.user_id, a.slot_start, x.app, x.secs
        FROM activity_slots a
        CROSS JOIN LATERAL (VALUES
          ((ARRAY['Figma','Visual Studio Code','Google Chrome','Notion','Adobe Photoshop'])[1 + abs(hashtext(a.user_id::text || a.slot_start::text)) % 5], 420),
          ((ARRAY['Slack','Google Chrome','Zoom'])[1 + abs(hashtext(a.slot_start::text)) % 3], 150)
        ) AS x(app, secs)
       WHERE a.workspace_id = ${ws.id}`;

    // Screenshots for the last few working days, one screen per tracked slot,
    // encrypted the same way the app does (the test server's key).
    await sql`UPDATE workspaces SET screenshots_enabled = true, screenshot_interval_min = 10 WHERE id = ${ws.id}`;
    const fixtures = ["canvas", "code", "board"].map((n) => readFileSync(path.join(__dirname, "fixtures", `screen-${n}.jpg`)));
    const slots = await sql<{ entry_id: string; user_id: string; slot: Date }[]>`
      SELECT e.id AS entry_id, e.user_id, g.slot
        FROM time_entries e
        CROSS JOIN LATERAL generate_series(to_timestamp(ceil(extract(epoch FROM e.started_at) / 600) * 600),
                                           e.ended_at - interval '10 minutes', interval '10 minutes') AS g(slot)
       WHERE e.workspace_id = ${ws.id} AND e.ended_at IS NOT NULL AND e.started_at > now() - interval '4 days'
       ORDER BY g.slot LIMIT 600`;
    for (const [i, s] of slots.entries()) {
      const id = randomUUID();
      const img = fixtures[(i + s.user_id.charCodeAt(0)) % fixtures.length];
      const at = new Date(new Date(s.slot).getTime() + (60 + (i * 37) % 420) * 1000);
      await sql`
        INSERT INTO screenshots (id, workspace_id, user_id, time_entry_id, captured_at, slot_start, mime, width, height, bytes, data, source, screen_index)
        VALUES (${id}, ${ws.id}, ${s.user_id}, ${s.entry_id}, ${at}, ${s.slot}, 'image/jpeg', 1280, 800, ${img.length},
                ${sealForTest(img, `${ws.id}:${id}`)}, 'desktop', 0)`;
    }

    // A client share link for Harbor & Pine, this month (copyable).
    const shareHash = createHash("sha256").update(SHARE_TOKEN).digest("hex");
    await sql`
      INSERT INTO share_links (workspace_id, title, token_hash, token_hint, client_id, date_from, date_to,
                               show_members, show_descriptions, show_amounts, created_by, show_activity, show_apps, show_screenshots, token_sealed)
      VALUES (${ws.id}, 'Harbor & Pine: progress report', ${shareHash},
              ${SHARE_TOKEN.slice(-4)}, ${clientIds[0]}, now()::date - 13, now()::date, true, true, true, ${ws.owner_id}, true, true, true,
              ${sealForTest(Buffer.from(SHARE_TOKEN), `share:${ws.id}:${shareHash}`)})`;

    // Two signed-in desktop apps, and a pending browser-approval code.
    await sql`
      INSERT INTO device_tokens (user_id, name, platform, app_version, token_hash, last_seen_at)
      VALUES (${ws.owner_id}, 'Studio workstation', 'windows', '1.0.0', ${"seed-a-" + slug}, now() - interval '3 minutes'),
             (${ws.owner_id}, 'Travel laptop (Surface)', 'windows', '1.0.0', ${"seed-b-" + slug}, now() - interval '2 days')`;
    await sql`
      INSERT INTO device_codes (code_hash, user_code, device_name, platform, expires_at)
      VALUES (${"seed-code-" + slug}, ${DEVICE_CODE}, 'Studio workstation', 'windows', now() + interval '1 hour')
      ON CONFLICT (user_code) DO UPDATE SET expires_at = excluded.expires_at, approved_at = NULL, consumed_at = NULL`;
  } finally {
    await sql.end();
  }
  return SHARE_TOKEN;
}

/**
 * A client viewer for Harbor & Pine (Elena Brooks), who signs in with the
 * owner's sample password. Adds a comment, a removal request and a past
 * sign-off so the portal has something to show. Returns her email.
 */
export async function seedClientViewer(slug: string): Promise<string> {
  const sql = postgres(process.env.SEED_DATABASE_URL!, { prepare: false, onnotice: () => {} });
  try {
    const [ws] = await sql`SELECT w.id, w.owner_id, u.password_hash FROM workspaces w JOIN users u ON u.id = w.owner_id WHERE w.slug = ${slug}`;
    const [client] = await sql`SELECT id FROM clients WHERE workspace_id = ${ws.id} AND name = 'Harbor & Pine'`;
    const email = `elena+${slug.slice(-6)}@harborpine.test`;
    const [u] = await sql`
      INSERT INTO users (email, name, password_hash, timezone, email_verified_at)
      VALUES (${email}, 'Elena Brooks', ${ws.password_hash}, 'Europe/London', now()) RETURNING id`;
    await sql`INSERT INTO memberships (workspace_id, user_id, role, client_id) VALUES (${ws.id}, ${u.id}, 'client_viewer', ${client.id})`;
    // Two slots of the most recent finished Harbor & Pine entry that has a screenshot.
    const slots = await sql<{ user_id: string; slot_start: Date }[]>`
      SELECT s.user_id, s.slot_start FROM screenshots s
        JOIN time_entries e ON e.id = s.time_entry_id JOIN projects p ON p.id = e.project_id
       WHERE s.workspace_id = ${ws.id} AND p.client_id = ${client.id} AND e.ended_at IS NOT NULL
       ORDER BY s.slot_start DESC LIMIT 2`;
    if (slots[0]) {
      await sql`INSERT INTO slot_comments (workspace_id, user_id, slot_start, author_id, kind, body, created_at)
                VALUES (${ws.id}, ${slots[0].user_id}, ${slots[0].slot_start}, ${u.id}, 'comment', 'Love where the homepage hero is going. Can we try the darker green?', now() - interval '2 hours'),
                       (${ws.id}, ${slots[0].user_id}, ${slots[0].slot_start}, ${ws.owner_id}, 'comment', 'Yes, we will send a darker option tomorrow.', now() - interval '90 minutes')`;
    }
    if (slots[1]) {
      await sql`INSERT INTO slot_comments (workspace_id, user_id, slot_start, author_id, kind, body)
                VALUES (${ws.id}, ${slots[1].user_id}, ${slots[1].slot_start}, ${u.id}, 'removal_request', 'This looks like a call with another client. Could you take it off?')`;
    }
    await sql`INSERT INTO client_approvals (workspace_id, client_id, week_start, status, decided_by, decided_at)
              VALUES (${ws.id}, ${client.id}, date_trunc('week', now())::date - 7, 'approved', ${u.id}, now() - interval '3 days')`;
    return email;
  } finally {
    await sql.end();
  }
}

/** Same format as src/server/vault.ts, with the e2e server's fixed key. */
function sealForTest(plain: Buffer, aad: string) {
  const key = process.env.SCREENSHOT_ENCRYPTION_KEY ? Buffer.from(process.env.SCREENSHOT_ENCRYPTION_KEY, "base64") : Buffer.alloc(32, 7);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(aad));
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), body]);
}
