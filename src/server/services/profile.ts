import "server-only";
import type { Tx } from "../db";
import { UserError } from "../errors";
import { sniffImage } from "../images";

export const AVATAR_MAX_BYTES = 200_000;

/** Saves the signed-in user's own profile photo (already resized by the browser). */
export async function setAvatar(tx: Tx, userId: string, bytes: Buffer) {
  const mime = sniffImage(bytes);
  if (!mime) throw new UserError("Use a JPEG, PNG or WebP image.");
  if (bytes.length > AVATAR_MAX_BYTES) throw new UserError("That photo is too large. Try a smaller one.");
  const row = await tx.one<{ avatar_updated_at: Date }>(
    `UPDATE users SET avatar = $2, avatar_mime = $3, avatar_updated_at = now(), updated_at = now()
      WHERE id = $1 RETURNING avatar_updated_at`,
    [userId, bytes, mime],
  );
  if (!row) throw new UserError("Couldn't save your photo.");
  return new Date(row.avatar_updated_at).getTime();
}

export async function removeAvatar(tx: Tx, userId: string) {
  await tx.q(`UPDATE users SET avatar = NULL, avatar_mime = NULL, avatar_updated_at = NULL, updated_at = now() WHERE id = $1`, [userId]);
}

/**
 * A user's photo, as seen by viewerId. Row Level Security on users only shows
 * people who share a workspace with the viewer (and the viewer themselves),
 * so this returns null for anyone else.
 */
export async function readAvatar(tx: Tx, userId: string) {
  return tx.one<{ avatar: Buffer; avatar_mime: string; avatar_updated_at: Date }>(
    `SELECT avatar, avatar_mime, avatar_updated_at FROM users WHERE id = $1 AND avatar IS NOT NULL AND deleted_at IS NULL`,
    [userId],
  );
}
