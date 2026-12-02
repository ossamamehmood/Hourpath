import "server-only";
import { withSystem } from "./db/context";

/**
 * Fixed-window rate limiter stored in Postgres, so it works across serverless
 * instances without another service. Returns true when the call is allowed.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  return withSystem(async (tx) => {
    const row = await tx.one<{ hits: number }>(
      `INSERT INTO rate_limits (key, hits, window_start) VALUES ($1, 1, now())
       ON CONFLICT (key) DO UPDATE SET
         hits = CASE WHEN rate_limits.window_start < now() - make_interval(secs => $2) THEN 1 ELSE rate_limits.hits + 1 END,
         window_start = CASE WHEN rate_limits.window_start < now() - make_interval(secs => $2) THEN now() ELSE rate_limits.window_start END
       RETURNING hits`,
      [key, windowSeconds],
    );
    return (row?.hits ?? 0) <= limit;
  });
}

export class RateLimitError extends Error {
  constructor() {
    super("Too many attempts. Please wait a few minutes and try again.");
  }
}
