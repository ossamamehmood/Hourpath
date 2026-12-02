import "server-only";
import { withSystem } from "../db/context";
import { hashPassword, randomToken, sha256, verifyPassword } from "../crypto";
import { sendEmail, type SendResult } from "../email";
import { appUrl } from "../request";
import { rateLimit, RateLimitError } from "../rate-limit";
import { fromDbError, UserError } from "../errors";
import { audit } from "./audit";

type Meta = { ipHash: string };

export async function signup(input: { name: string; email: string; password: string; timezone: string }, meta: Meta) {
  if (!(await rateLimit(`signup:${meta.ipHash}`, 8, 3600))) throw new RateLimitError();
  const passwordHash = await hashPassword(input.password);
  try {
    const user = await withSystem(async (tx) => {
      const u = await tx.one<{ id: string }>(
        `INSERT INTO users (email, name, password_hash, timezone) VALUES ($1, $2, $3, $4) RETURNING id`,
        [input.email, input.name, passwordHash, input.timezone],
      );
      await audit(tx, { actorId: u!.id, action: "auth.signup", ipHash: meta.ipHash });
      return u!;
    });
    const mail = await sendVerification(user.id, input.email, input.name);
    return { userId: user.id, mail };
  } catch (err) {
    const friendly = fromDbError(err);
    if (friendly) throw friendly;
    throw err;
  }
}

export async function login(input: { email: string; password: string }, meta: Meta) {
  const okIp = await rateLimit(`login-ip:${meta.ipHash}`, 30, 900);
  const okAcct = await rateLimit(`login:${input.email}`, 10, 900);
  if (!okIp || !okAcct) throw new RateLimitError();
  const user = await withSystem((tx) =>
    tx.one<{ id: string; password_hash: string | null }>(
      `SELECT id, password_hash FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [input.email],
    ),
  );
  const valid = await verifyPassword(input.password, user?.password_hash);
  await withSystem((tx) =>
    audit(tx, {
      actorId: user?.id ?? null,
      action: valid ? "auth.login" : "auth.login_failed",
      ipHash: meta.ipHash,
      metadata: valid ? {} : { email_domain: input.email.split("@")[1] },
    }),
  );
  if (!user || !valid) throw new UserError("That email and password don't match an account.");
  return { userId: user.id };
}

async function issueToken(userId: string, kind: "verify_email" | "reset_password", ttlMinutes: number) {
  const token = randomToken(32);
  await withSystem(async (tx) => {
    // Only the newest link of each kind stays valid.
    await tx.q(`UPDATE email_tokens SET used_at = now() WHERE user_id = $1 AND kind = $2 AND used_at IS NULL`, [userId, kind]);
    await tx.q(
      `INSERT INTO email_tokens (user_id, kind, token_hash, expires_at) VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
      [userId, kind, sha256(token), ttlMinutes],
    );
  });
  return token;
}

async function consumeToken(token: string, kind: "verify_email" | "reset_password") {
  if (!token || token.length > 100) return null;
  return withSystem((tx) =>
    tx.one<{ user_id: string }>(
      `UPDATE email_tokens SET used_at = now()
        WHERE token_hash = $1 AND kind = $2 AND used_at IS NULL AND expires_at > now()
        RETURNING user_id`,
      [sha256(token), kind],
    ),
  );
}

export async function sendVerification(userId: string, email: string, name: string): Promise<SendResult> {
  const token = await issueToken(userId, "verify_email", 60 * 24);
  return sendEmail({
    to: email,
    subject: "Confirm your HourPath email",
    heading: `Welcome to HourPath, ${name.split(" ")[0]}`,
    body: "Confirm this is your email address so you can invite your team and receive timesheet updates. The link works for 24 hours.",
    cta: { label: "Confirm email", href: `${appUrl()}/verify-email?token=${token}` },
  });
}

export async function resendVerification(userId: string) {
  if (!(await rateLimit(`verify-resend:${userId}`, 5, 3600))) throw new RateLimitError();
  const u = await withSystem((tx) =>
    tx.one<{ email: string; name: string; email_verified_at: Date | null }>(
      `SELECT email, name, email_verified_at FROM users WHERE id = $1`,
      [userId],
    ),
  );
  if (!u) throw new UserError("Account not found.");
  if (u.email_verified_at) return { ok: true as const, already: true };
  return { ...(await sendVerification(userId, u.email, u.name)), already: false };
}

export async function verifyEmail(token: string) {
  const row = await consumeToken(token, "verify_email");
  if (!row) return false;
  await withSystem(async (tx) => {
    await tx.q(`UPDATE users SET email_verified_at = coalesce(email_verified_at, now()), updated_at = now() WHERE id = $1`, [row.user_id]);
    await audit(tx, { actorId: row.user_id, action: "auth.email_verified" });
  });
  return true;
}

/** Always resolves the same way so the form can't be used to discover accounts. */
export async function requestPasswordReset(emailAddr: string, meta: Meta) {
  const okIp = await rateLimit(`reset-ip:${meta.ipHash}`, 10, 3600);
  const okAcct = await rateLimit(`reset:${emailAddr}`, 4, 3600);
  if (!okIp || !okAcct) throw new RateLimitError();
  const user = await withSystem((tx) =>
    tx.one<{ id: string; name: string }>(`SELECT id, name FROM users WHERE email = $1 AND deleted_at IS NULL`, [emailAddr]),
  );
  if (!user) return { ok: true as const };
  const token = await issueToken(user.id, "reset_password", 60);
  await withSystem((tx) => audit(tx, { actorId: user.id, action: "auth.password_reset_requested", ipHash: meta.ipHash }));
  const res = await sendEmail({
    to: emailAddr,
    subject: "Reset your HourPath password",
    heading: "Reset your password",
    body: "Someone asked to reset the password for this account. If it was you, choose a new password below. The link works for 1 hour and can be used once.",
    cta: { label: "Choose a new password", href: `${appUrl()}/reset-password?token=${token}` },
  });
  return res;
}

export async function resetPassword(token: string, newPassword: string, meta: Meta) {
  const row = await consumeToken(token, "reset_password");
  if (!row) throw new UserError("This reset link has expired or was already used. Request a new one.");
  const hash = await hashPassword(newPassword);
  await withSystem(async (tx) => {
    await tx.q(
      `UPDATE users SET password_hash = $2, email_verified_at = coalesce(email_verified_at, now()), updated_at = now() WHERE id = $1`,
      [row.user_id, hash],
    );
    // Sign out everywhere after a reset.
    await tx.q(`DELETE FROM sessions WHERE user_id = $1`, [row.user_id]);
    await tx.q(`UPDATE device_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [row.user_id]);
    await audit(tx, { actorId: row.user_id, action: "auth.password_reset", ipHash: meta.ipHash });
  });
  return { userId: row.user_id };
}

export async function changePassword(userId: string, current: string, next: string, meta: Meta) {
  if (!(await rateLimit(`pwchange:${userId}`, 10, 3600))) throw new RateLimitError();
  const u = await withSystem((tx) => tx.one<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = $1`, [userId]));
  if (!(await verifyPassword(current, u?.password_hash))) throw new UserError("Your current password is incorrect.", "current");
  const hash = await hashPassword(next);
  await withSystem(async (tx) => {
    await tx.q(`UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1`, [userId, hash]);
    await audit(tx, { actorId: userId, action: "auth.password_changed", ipHash: meta.ipHash });
  });
}
