import "server-only";
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { UserError } from "./errors";

/**
 * Encrypted workspace backups (.hourpath files).
 *
 * Only this server can open one: the key never leaves the server and isn't in
 * the file. AES-256-GCM authenticates both the readable header and the
 * contents, so a file that was edited, truncated or made elsewhere is refused.
 *
 * Layout: "HPBK" | version (1 byte) | header length (uint32 BE) | header JSON |
 *         IV (12) | tag (16) | ciphertext of gzip(JSON)
 * The bytes before the IV are the GCM additional data.
 *
 * Key: BACKUP_ENCRYPTION_KEY (base64, 32 bytes) when set, otherwise derived
 * with HKDF from SCREENSHOT_ENCRYPTION_KEY. Changing the key makes older
 * backups unreadable, so treat it like the screenshot key: set once, keep.
 */
const MAGIC = Buffer.from("HPBK");
const VERSION = 1;
export const BACKUP_MAX_BYTES = 4 * 1024 * 1024; // Vercel's request body cap is 4.5 MB.
const MAX_PLAIN_BYTES = 200 * 1024 * 1024; // refuse gzip bombs

export type BackupHeader = { format: "hourpath-backup"; v: 1; id: string; workspace: string; exported_at: string; kid: string };

function decodeKey(name: string): Buffer | null {
  const raw = process.env[name];
  if (!raw) return null;
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32) throw new Error(`${name} must be 32 bytes, base64 encoded.`);
  return buf;
}

function key(): Buffer {
  const own = decodeKey("BACKUP_ENCRYPTION_KEY");
  if (own) return own;
  const base = decodeKey("SCREENSHOT_ENCRYPTION_KEY");
  if (base) return Buffer.from(hkdfSync("sha256", base, Buffer.from("hourpath"), Buffer.from("workspace-backup-v1"), 32));
  if (process.env.NODE_ENV === "production") throw new Error("No backup key: set BACKUP_ENCRYPTION_KEY or SCREENSHOT_ENCRYPTION_KEY.");
  return createHash("sha256").update("hourpath-dev-only-backup-key").digest();
}

/** Short fingerprint of the key, so a file made with another key gets a clear message. */
function keyId(k: Buffer) {
  return createHash("sha256").update(k).digest("hex").slice(0, 12);
}

export function sealBackup(data: unknown, workspaceName: string): { bytes: Buffer; header: BackupHeader } {
  const k = key();
  const header: BackupHeader = {
    format: "hourpath-backup",
    v: 1,
    id: randomUUID(),
    workspace: workspaceName,
    exported_at: new Date().toISOString(),
    kid: keyId(k),
  };
  const headerBytes = Buffer.from(JSON.stringify(header));
  const len = Buffer.alloc(4);
  len.writeUInt32BE(headerBytes.length);
  const aad = Buffer.concat([MAGIC, Buffer.from([VERSION]), len, headerBytes]);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  cipher.setAAD(aad);
  const body = Buffer.concat([cipher.update(gzipSync(Buffer.from(JSON.stringify(data)))), cipher.final()]);
  return { bytes: Buffer.concat([aad, iv, cipher.getAuthTag(), body]), header };
}

const BAD = "This isn't a HourPath backup, or it was changed after it was downloaded.";

export function openBackup(file: Buffer): { header: BackupHeader; data: unknown } {
  if (file.length < 4 + 1 + 4 + 2 + 28 || !file.subarray(0, 4).equals(MAGIC)) throw new UserError(BAD);
  if (file[4] !== VERSION) throw new UserError("This backup was made by a newer version of HourPath.");
  const hlen = file.readUInt32BE(5);
  if (hlen > 4096 || 9 + hlen + 28 > file.length) throw new UserError(BAD);
  const aad = file.subarray(0, 9 + hlen);
  let header: BackupHeader;
  try {
    header = JSON.parse(file.subarray(9, 9 + hlen).toString("utf8"));
  } catch {
    throw new UserError(BAD);
  }
  if (header?.format !== "hourpath-backup") throw new UserError(BAD);
  const k = key();
  if (header.kid !== keyId(k)) throw new UserError("This backup was made by a different HourPath server, so it can't be opened here.");
  const iv = file.subarray(9 + hlen, 9 + hlen + 12);
  const tag = file.subarray(9 + hlen + 12, 9 + hlen + 28);
  let zipped: Buffer;
  try {
    const decipher = createDecipheriv("aes-256-gcm", k, iv);
    decipher.setAAD(aad);
    decipher.setAuthTag(tag);
    zipped = Buffer.concat([decipher.update(file.subarray(9 + hlen + 28)), decipher.final()]);
  } catch {
    throw new UserError(BAD);
  }
  let data: unknown;
  try {
    data = JSON.parse(gunzipSync(zipped, { maxOutputLength: MAX_PLAIN_BYTES }).toString("utf8"));
  } catch {
    throw new UserError(BAD);
  }
  return { header, data };
}
