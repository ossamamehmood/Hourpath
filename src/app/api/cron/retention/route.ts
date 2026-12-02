import { withSystem } from "@/server/db/context";
import { purgeExpiredScreenshots } from "@/server/services/screenshots";

export const runtime = "nodejs";

/**
 * Daily housekeeping (vercel.json cron): screenshot retention, expired
 * sessions and tokens, stale rate-limit rows, old share-link access logs.
 * Vercel sends "Authorization: Bearer $CRON_SECRET".
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await withSystem(async (tx) => {
    const screenshots = await purgeExpiredScreenshots(tx);
    const sessions = (await tx.q(`DELETE FROM sessions WHERE expires_at < now() RETURNING id`)).length;
    const tokens = (await tx.q(`DELETE FROM email_tokens WHERE expires_at < now() - interval '7 days' RETURNING id`)).length;
    const limits = (await tx.q(`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day' RETURNING key`)).length;
    const access = (await tx.q(`DELETE FROM share_link_access WHERE accessed_at < now() - interval '365 days' RETURNING id`)).length;
    return { screenshots, sessions, tokens, limits, access };
  });
  return Response.json({ ok: true, ...result });
}
