import "server-only";
import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Minimal database layer over two drivers:
 *  - postgres.js against Neon (production, preview, any DATABASE_URL)
 *  - PGlite, an in-process Postgres (local dev without DATABASE_URL, tests)
 * All SQL is hand-written and parameterised ($1, $2...). See docs/ARCHITECTURE.md.
 */

export type Row = Record<string, unknown>;

export interface Tx {
  q<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
  one<T = Row>(text: string, params?: unknown[]): Promise<T | null>;
  /** Run a multi-statement script without parameters (migrations only). */
  exec(text: string): Promise<void>;
}

export interface Database {
  kind: "postgres" | "pglite";
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function wrap(
  run: (text: string, params?: unknown[]) => Promise<unknown[]>,
  exec: (text: string) => Promise<unknown>,
): Tx {
  return {
    exec: async (text: string) => {
      await exec(text);
    },
    q: async <T,>(text: string, params?: unknown[]) => (await run(text, params)) as T[],
    one: async <T,>(text: string, params?: unknown[]) => {
      const rows = (await run(text, params)) as T[];
      return rows[0] ?? null;
    },
  };
}

async function createPostgres(url: string): Promise<Database> {
  const postgres = (await import("postgres")).default;
  const sql = postgres(url, {
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    // Neon's pooled endpoint runs PgBouncer in transaction mode.
    prepare: false,
  });
  return {
    kind: "postgres",
    transaction: (fn) =>
      sql.begin((s) =>
        fn(
          wrap(
            (text, params) => s.unsafe(text, (params ?? []) as never[]) as Promise<unknown[]>,
            (text) => s.unsafe(text).simple(),
          ),
        ),
      ) as unknown as Promise<never>,
    close: () => sql.end({ timeout: 5 }),
  };
}

export async function createPglite(dataDir?: string): Promise<Database> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
  const pg = await PGlite.create({ dataDir, extensions: { btree_gist } });
  return {
    kind: "pglite",
    transaction: (fn) =>
      pg.transaction((t) =>
        fn(
          wrap(
            async (text, params) => (await t.query(text, params as unknown[])).rows,
            (text) => t.exec(text),
          ),
        ),
      ),
    close: () => pg.close(),
  };
}

/* ------------------------------------------------------------------------- */
/* Migrations                                                                 */
/* ------------------------------------------------------------------------- */

export async function migrate(db: Database, dir = path.join(process.cwd(), "db", "migrations")) {
  const files = (await readdir(/*turbopackIgnore: true*/ dir)).filter((f) => f.endsWith(".sql")).sort();
  await db.transaction(async (tx) => {
    await tx.q(`CREATE TABLE IF NOT EXISTS hp_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  });
  const applied = new Set(
    (await db.transaction((tx) => tx.q<{ name: string }>(`SELECT name FROM hp_migrations`))).map((r) => r.name),
  );
  const ran: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const body = await readFile(path.join(/*turbopackIgnore: true*/ dir, file), "utf8");
    await db.transaction(async (tx) => {
      // Serialise concurrent migrators (two deploys building at once).
      if (db.kind === "postgres") await tx.q(`SELECT pg_advisory_xact_lock(814220)`);
      const again = await tx.one(`SELECT 1 FROM hp_migrations WHERE name = $1`, [file]);
      if (again) return;
      await tx.exec(body);
      await tx.q(`INSERT INTO hp_migrations (name) VALUES ($1)`, [file]);
      ran.push(file);
    });
  }
  return ran;
}

/* ------------------------------------------------------------------------- */
/* Singleton                                                                  */
/* ------------------------------------------------------------------------- */

const globalForDb = globalThis as unknown as { __hpDb?: Promise<Database> };

export function getDb(): Promise<Database> {
  if (!globalForDb.__hpDb) {
    globalForDb.__hpDb = (async () => {
      const url = process.env.DATABASE_URL;
      if (url) return createPostgres(url);
      if (process.env.NODE_ENV === "production" && process.env.HP_ALLOW_EPHEMERAL_DB !== "1") {
        throw new Error("DATABASE_URL is not configured. Connect a Postgres database in Vercel.");
      }
      // Local development: a file-backed in-process Postgres, migrated on boot.
      const dir = process.env.PGLITE_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "pglite");
      await mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
      const db = await createPglite(dir);
      await migrate(db);
      return db;
    })();
    globalForDb.__hpDb.catch(() => {
      globalForDb.__hpDb = undefined;
    });
  }
  return globalForDb.__hpDb;
}

/** Test hook: inject a database instance. */
export function __setDb(db: Database | undefined) {
  globalForDb.__hpDb = db ? Promise.resolve(db) : undefined;
}

/** False in production until a Postgres database is connected in Vercel. */
export function isDbConfigured() {
  return Boolean(process.env.DATABASE_URL) || process.env.NODE_ENV !== "production" || process.env.HP_ALLOW_EPHEMERAL_DB === "1";
}
