// Applies db/migrations/*.sql in order. Runs during `npm run build` on Vercel
// when DATABASE_URL is set (production and, with Neon branching, previews).
// Safe to run repeatedly and concurrently: applied files are recorded in
// hp_migrations and an advisory lock serialises migrators.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.log("[migrate] DATABASE_URL not set; skipping migrations.");
  process.exit(0);
}

const sql = postgres(url, { max: 1, prepare: false, onnotice: (n) => console.log(`[migrate] notice: ${n.message}`) });
const dir = path.join(process.cwd(), "db", "migrations");

try {
  await sql`CREATE TABLE IF NOT EXISTS hp_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  let applied = 0;
  for (const file of files) {
    await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(814220)`;
      const [done] = await tx`SELECT 1 FROM hp_migrations WHERE name = ${file}`;
      if (done) return;
      const body = await readFile(path.join(dir, file), "utf8");
      await tx.unsafe(body).simple();
      await tx`INSERT INTO hp_migrations (name) VALUES (${file})`;
      console.log(`[migrate] applied ${file}`);
      applied++;
    });
  }
  console.log(`[migrate] done (${applied} new, ${files.length} total)`);
} catch (err) {
  console.error("[migrate] failed:", err);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
