"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withSystem } from "@/server/db/context";
import { openPublicReport } from "@/server/services/share";
import { requestMeta } from "@/server/request";
import { rateLimit } from "@/server/rate-limit";
import { hmac } from "@/server/crypto";

/** Share tokens are 32 random bytes, base64url encoded (43 characters). */
const SHARE_TOKEN = /^[A-Za-z0-9_-]{20,100}$/;

/** Verifies a share-link password and sets a short-lived, link-scoped unlock cookie. */
export async function unlockReport(token: string, fd: FormData) {
  // Bound action arguments come back from the browser, so never trust them:
  // a crafted token could otherwise turn the redirects below into an open redirect.
  if (typeof token !== "string" || !SHARE_TOKEN.test(token)) redirect("/");
  const meta = await requestMeta();
  // Per-IP and per-link caps, so rotating IPs can't brute-force a link's password.
  const okIp = await rateLimit(`share-pw:${meta.ipHash}:${token.slice(0, 12)}`, 10, 900);
  const okLink = await rateLimit(`share-pw-link:${token.slice(0, 16)}`, 60, 3600);
  if (!okIp || !okLink) {
    redirect(`/r/${token}?e=limit`);
  }
  const password = String(fd.get("password") ?? "").slice(0, 200);
  const res = await withSystem((tx) => openPublicReport(tx, token, { password, ipHash: meta.ipHash, userAgent: meta.userAgent }));
  if (res.status === "ok") {
    const jar = await cookies();
    jar.set(`hp_r_${hmac(token).slice(0, 16)}`, hmac(`unlock:${token}`), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: `/r/${token}`,
      maxAge: 60 * 60 * 8,
    });
    redirect(`/r/${token}`);
  }
  redirect(`/r/${token}?e=pw`);
}
