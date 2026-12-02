import { connection } from "next/server";

export async function GET() {
  // Opt out of prerendering so the timestamp is fresh on every request.
  await connection();
  return Response.json({
    status: "ok",
    service: "hourpath",
    env: process.env.VERCEL_ENV ?? "development",
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    time: new Date().toISOString(),
  });
}
