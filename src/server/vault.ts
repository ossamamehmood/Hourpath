import "server-only";
import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";

/**
 * Application-level encryption for sensitive blobs (screenshots).
 * AES-256-GCM, random 96-bit IV per item, key from SCREENSHOT_ENCRYPTION_KEY
 * (base64, 32 bytes) set only in Vercel environment variables.
 * Layout: [1 byte version][12 byte IV][16 byte tag][ciphertext]
 */
const VERSION = 1;

function key(): Buffer {
  const raw = process.env.SCREENSHOT_ENCRYPTION_KEY;
  if (raw) {
    const buf = Buffer.from(raw, "base64");
    if (buf.length !== 32) throw new Error("SCREENSHOT_ENCRYPTION_KEY must be 32 bytes, base64 encoded.");
    return buf;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("SCREENSHOT_ENCRYPTION_KEY is not configured.");
  }
  return createHash("sha256").update("hourpath-dev-only-key").digest();
}

export function isVaultConfigured() {
  return Boolean(process.env.SCREENSHOT_ENCRYPTION_KEY) || process.env.NODE_ENV !== "production";
}

export function seal(plain: Buffer, aad: string): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(aad));
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]);
}

export function open(sealed: Buffer | Uint8Array, aad: string): Buffer {
  const buf = Buffer.from(sealed);
  if (buf[0] !== VERSION) throw new Error("Unknown vault version");
  const iv = buf.subarray(1, 13);
  const tag = buf.subarray(13, 29);
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(buf.subarray(29)), decipher.final()]);
}
