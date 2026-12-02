import { connection } from "next/server";
import { isDbConfigured } from "@/server/db";
import { withSystem } from "@/server/db/context";

async function checkDatabase() {
  if (!isDbConfigured()) return { database: "not_configured" as const };
  try {
    const row = await withSystem((tx) =>
      tx.one<{ role: string; schema: boolean }>(
        `SELECT current_user AS role, to_regclass('public.time_entries') IS NOT NULL AS schema`,
      ),
    );
    // Report only whether the restricted role is in use, never connection details.
    return { database: "ok" as const, rls_role: row?.role === "hourpath_app", schema: row?.schema === true };
  } catch {
    return { database: "error" as const };
  }
}

export async function GET() {
  // Opt out of prerendering so the result is fresh on every request.
  await connection();
  const db = await checkDatabase();
  return Response.json(
    {
      status: db.database === "error" ? "degraded" : "ok",
      service: "hourpath",
      env: process.env.VERCEL_ENV ?? "development",
      commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      ...db,
      time: new Date().toISOString(),
    },
    { status: db.database === "error" ? 503 : 200, headers: { "Cache-Control": "no-store" } },
  );
}
