import "server-only";
import { withSystem } from "../db/context";
import type { Tx } from "../db";
import { randomToken, sha256 } from "../crypto";
import { rateLimit, RateLimitError } from "../rate-limit";
import { NotFoundError, UserError } from "../errors";
import { audit } from "./audit";
import { login } from "./auth";

/**
 * Desktop app sign-ins.
 *
 * The app holds a long random bearer token ("hpd_..."). Only its SHA-256 is
 * stored, so a database leak can't be replayed. Tokens never expire on their
 * own (a tracker has to survive weeks offline) but are revoked by:
 *  - the person, in Account → Devices
 *  - signing out in the app
 *  - a password reset (every device is signed out)
 *  - the account being deleted (ON DELETE CASCADE)
 *
 * Two ways to get a token:
 *  1. Email + password typed into the app (same rate limits as the website).
 *  2. Browser approval: the app shows a short code, the person opens
 *     /device in a browser where they're already signed in and approves it.
 *     Works with any sign-in method and never puts the password in the app.
 */

export const PLATFORMS = ["windows", "macos", "linux"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const TOKEN_PREFIX = "hpd_";
const CODE_TTL_SECONDS = 600;
export const POLL_INTERVAL_SECONDS = 5;
// No 0/O, 1/I/L, so codes are easy to read aloud and type.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

type Meta = { ipHash: string };
type DeviceInput = { deviceName: string; platform: Platform; appVersion?: string | null };

export type DeviceAuth = { deviceId: string; userId: string };

function cleanInput(input: DeviceInput) {
  const name = (input.deviceName ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || "Desktop";
  if (!PLATFORMS.includes(input.platform)) throw new UserError("Unknown platform.");
  const appVersion = input.appVersion ? String(input.appVersion).slice(0, 40) : null;
  return { name, platform: input.platform, appVersion };
}

async function issue(tx: Tx, userId: string, input: DeviceInput) {
  const { name, platform, appVersion } = cleanInput(input);
  const token = TOKEN_PREFIX + randomToken(32);
  const row = await tx.one<{ id: string }>(
    `INSERT INTO device_tokens (user_id, name, platform, app_version, token_hash, last_seen_at)
     VALUES ($1, $2, $3, $4, $5, now()) RETURNING id`,
    [userId, name, platform, appVersion, sha256(token)],
  );
  return { token, deviceId: row!.id };
}

/** Email and password typed into the desktop app. */
export async function deviceLogin(input: { email: string; password: string } & DeviceInput, meta: Meta) {
  const { userId } = await login({ email: input.email, password: input.password }, meta);
  return withSystem(async (tx) => {
    const res = await issue(tx, userId, input);
    await audit(tx, { actorId: userId, action: "device.signed_in", ipHash: meta.ipHash, metadata: { device_id: res.deviceId, method: "password" } });
    return { ...res, userId };
  });
}

function makeUserCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const chars = Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

export function normalizeUserCode(raw: string) {
  const c = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : null;
}

/** Step 1 of browser approval: the app asks for a code. */
export async function startDeviceCode(input: DeviceInput, meta: Meta) {
  if (!(await rateLimit(`device-code:${meta.ipHash}`, 20, 3600))) throw new RateLimitError();
  const { name, platform } = cleanInput(input);
  const deviceCode = randomToken(32);
  return withSystem(async (tx) => {
    // Tidy codes that are long gone.
    await tx.q(`DELETE FROM device_codes WHERE expires_at < now() - interval '1 day'`);
    for (let attempt = 0; attempt < 5; attempt++) {
      const userCode = makeUserCode();
      const row = await tx.one<{ user_code: string }>(
        `INSERT INTO device_codes (code_hash, user_code, device_name, platform, expires_at)
         VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5))
         ON CONFLICT (user_code) DO NOTHING RETURNING user_code`,
        [sha256(deviceCode), userCode, name, platform, CODE_TTL_SECONDS],
      );
      if (row) return { deviceCode, userCode, expiresIn: CODE_TTL_SECONDS, interval: POLL_INTERVAL_SECONDS };
    }
    throw new Error("Could not allocate a device code");
  });
}

/** The approve page reads the pending request so the person can check the device name. */
export async function findDeviceCode(userCodeRaw: string) {
  const userCode = normalizeUserCode(userCodeRaw);
  if (!userCode) return null;
  return withSystem((tx) =>
    tx.one<{ user_code: string; device_name: string; platform: Platform; expires_at: Date }>(
      `SELECT user_code, device_name, platform, expires_at FROM device_codes
        WHERE user_code = $1 AND expires_at > now() AND approved_at IS NULL AND consumed_at IS NULL`,
      [userCode],
    ),
  );
}

/** Step 2: the signed-in person approves (or denies) it in the browser. */
export async function decideDeviceCode(userId: string, userCodeRaw: string, approve: boolean, meta: Meta) {
  if (!(await rateLimit(`device-approve:${userId}`, 20, 3600))) throw new RateLimitError();
  const userCode = normalizeUserCode(userCodeRaw);
  if (!userCode) throw new UserError("Enter the 8-character code shown in the app.");
  return withSystem(async (tx) => {
    const row = approve
      ? await tx.one<{ device_name: string }>(
          `UPDATE device_codes SET user_id = $2, approved_at = now()
            WHERE user_code = $1 AND expires_at > now() AND approved_at IS NULL AND consumed_at IS NULL
            RETURNING device_name`,
          [userCode, userId],
        )
      : await tx.one<{ device_name: string }>(
          // Denying burns the code; the app sees it as expired.
          `UPDATE device_codes SET consumed_at = now(), expires_at = now()
            WHERE user_code = $1 AND expires_at > now() AND approved_at IS NULL AND consumed_at IS NULL
            RETURNING device_name`,
          [userCode],
        );
    if (!row) throw new UserError("That code has expired or was already used. Start again in the app.");
    await audit(tx, { actorId: userId, action: approve ? "device.approved" : "device.denied", ipHash: meta.ipHash, metadata: { device_name: row.device_name } });
    return { deviceName: row.device_name };
  });
}

export type PollResult =
  | { status: "pending" }
  | { status: "expired" }
  | { status: "approved"; token: string; deviceId: string; userId: string };

/** Step 3: the app polls until the code is approved, then gets its token once. */
export async function pollDeviceCode(deviceCode: string, appVersion: string | null, meta: Meta): Promise<PollResult> {
  if (!deviceCode || deviceCode.length > 100) return { status: "expired" };
  if (!(await rateLimit(`device-poll:${sha256(deviceCode)}`, 200, CODE_TTL_SECONDS))) throw new RateLimitError();
  return withSystem(async (tx) => {
    const row = await tx.one<{ user_id: string | null; device_name: string; platform: Platform; approved: boolean; live: boolean }>(
      `SELECT user_id, device_name, platform, approved_at IS NOT NULL AS approved,
              (expires_at > now() AND consumed_at IS NULL) AS live
         FROM device_codes WHERE code_hash = $1 FOR UPDATE`,
      [sha256(deviceCode)],
    );
    if (!row || !row.live) return { status: "expired" };
    if (!row.approved || !row.user_id) return { status: "pending" };
    await tx.q(`UPDATE device_codes SET consumed_at = now() WHERE code_hash = $1`, [sha256(deviceCode)]);
    const res = await issue(tx, row.user_id, { deviceName: row.device_name, platform: row.platform, appVersion });
    await audit(tx, { actorId: row.user_id, action: "device.signed_in", ipHash: meta.ipHash, metadata: { device_id: res.deviceId, method: "browser" } });
    return { status: "approved", ...res, userId: row.user_id };
  });
}

/** Resolves a bearer token to its user. Null when missing, unknown or revoked. */
export async function authenticateDevice(authorization: string | null, appVersion?: string | null): Promise<DeviceAuth | null> {
  const m = /^Bearer\s+(hpd_[A-Za-z0-9_-]{20,100})$/.exec(authorization ?? "");
  if (!m) return null;
  return withSystem(async (tx) => {
    const row = await tx.one<{ id: string; user_id: string; stale: boolean }>(
      `SELECT d.id, d.user_id, (d.last_seen_at IS NULL OR d.last_seen_at < now() - interval '5 minutes') AS stale
         FROM device_tokens d JOIN users u ON u.id = d.user_id
        WHERE d.token_hash = $1 AND d.revoked_at IS NULL AND u.deleted_at IS NULL`,
      [sha256(m[1])],
    );
    if (!row) return null;
    // Keep "last seen" fresh without a write on every request.
    if (row.stale) {
      await tx.q(`UPDATE device_tokens SET last_seen_at = now(), app_version = coalesce($2, app_version) WHERE id = $1`, [
        row.id,
        appVersion ? String(appVersion).slice(0, 40) : null,
      ]);
    }
    return { deviceId: row.id, userId: row.user_id };
  });
}

export type DeviceRow = {
  id: string;
  name: string;
  platform: Platform;
  app_version: string | null;
  created_at: Date;
  last_seen_at: Date | null;
};

export async function listDevices(userId: string): Promise<DeviceRow[]> {
  return withSystem((tx) =>
    tx.q<DeviceRow>(
      `SELECT id, name, platform, app_version, created_at, last_seen_at FROM device_tokens
        WHERE user_id = $1 AND revoked_at IS NULL ORDER BY coalesce(last_seen_at, created_at) DESC`,
      [userId],
    ),
  );
}

export async function revokeDevice(userId: string, deviceId: string, meta: Meta & { by?: "app" | "web" } = { ipHash: "" }) {
  return withSystem(async (tx) => {
    const row = await tx.one<{ id: string; name: string }>(
      `UPDATE device_tokens SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id, name`,
      [deviceId, userId],
    );
    if (!row) throw new NotFoundError("Device");
    await audit(tx, { actorId: userId, action: "device.revoked", ipHash: meta.ipHash, metadata: { device_id: row.id, by: meta.by ?? "web" } });
    return row;
  });
}
