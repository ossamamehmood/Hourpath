import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withSystem } from "../db/context";
import { randomToken, sha256 } from "../crypto";
import { requestMeta } from "../request";

const SESSION_DAYS = 30;
const secure = process.env.NODE_ENV === "production";
// __Host- prefix: Secure, Path=/, no Domain. Pins the cookie to this exact host.
export const SESSION_COOKIE = secure ? "__Host-hp_session" : "hp_session";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  timezone: string;
  theme: "system" | "light" | "dark";
  /** Photo version (ms since epoch), or null for initials. */
  avatarVersion: number | null;
};

export async function createSession(userId: string) {
  const token = randomToken(32);
  const meta = await requestMeta();
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  await withSystem((tx) =>
    tx.q(`INSERT INTO sessions (id, user_id, expires_at, ip, user_agent) VALUES ($1, $2, $3, $4, $5)`, [
      sha256(token),
      userId,
      expires,
      meta.ipHash,
      meta.userAgent,
    ]),
  );
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await withSystem((tx) => tx.q(`DELETE FROM sessions WHERE id = $1`, [sha256(token)]));
  }
  jar.delete(SESSION_COOKIE);
}

export async function destroyAllSessions(userId: string, exceptCurrent = false) {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  await withSystem((tx) =>
    exceptCurrent && token
      ? tx.q(`DELETE FROM sessions WHERE user_id = $1 AND id <> $2`, [userId, sha256(token)])
      : tx.q(`DELETE FROM sessions WHERE user_id = $1`, [userId]),
  );
}

/** Current user for this request, or null. Cached per request. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const id = sha256(token);
  const row = await withSystem(async (tx) => {
    const r = await tx.one<{
      user_id: string;
      email: string;
      name: string;
      email_verified_at: Date | null;
      timezone: string;
      theme: SessionUser["theme"];
      last_seen_at: Date;
      avatar_updated_at: Date | null;
    }>(
      `SELECT s.user_id, s.last_seen_at, u.email, u.name, u.email_verified_at, u.timezone, u.theme, u.avatar_updated_at
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = $1 AND s.expires_at > now() AND u.deleted_at IS NULL`,
      [id],
    );
    // Sliding expiry, written at most once an hour.
    if (r && Date.now() - new Date(r.last_seen_at).getTime() > 3600_000) {
      await tx.q(`UPDATE sessions SET last_seen_at = now(), expires_at = now() + interval '${SESSION_DAYS} days' WHERE id = $1`, [id]);
    }
    return r;
  });
  if (!row) return null;
  return {
    id: row.user_id,
    email: row.email,
    name: row.name,
    emailVerified: Boolean(row.email_verified_at),
    timezone: row.timezone,
    theme: row.theme,
    avatarVersion: row.avatar_updated_at ? new Date(row.avatar_updated_at).getTime() : null,
  };
});

export async function requireUser(next?: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  return user;
}
