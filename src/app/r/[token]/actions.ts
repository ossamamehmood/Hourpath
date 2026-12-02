"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withSystem } from "@/server/db/context";
import { openPublicReport } from "@/server/services/share";
import { requestMeta } from "@/server/request";
import { rateLimit } from "@/server/rate-limit";
import { hmac } from "@/server/crypto";

/** Verifies a share-link password and sets a short-lived, link-scoped unlock cookie. */
export async function unlockReport(token: string, fd: FormData) {
  const meta = await requestMeta();
  if (!(await rateLimit(`share-pw:${meta.ipHash}:${token.slice(0, 12)}`, 10, 900))) {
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
