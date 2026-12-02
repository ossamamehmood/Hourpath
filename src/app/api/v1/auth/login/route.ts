import { apiError, apiJson, errorResponse, readJson } from "@/server/api-v1";
import { deviceLogin, PLATFORMS, type Platform } from "@/server/services/devices";
import { requestMeta } from "@/server/request";

export const runtime = "nodejs";

/** Email and password typed into the desktop app. Returns a device token. */
export async function POST(req: Request) {
  const body = await readJson<{ email?: string; password?: string; deviceName?: string; platform?: string; appVersion?: string }>(req);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  const platform = body?.platform as Platform;
  if (!email || !password || password.length > 200 || email.length > 254) return apiError(400, "invalid", "Enter your email and password.");
  if (!PLATFORMS.includes(platform)) return apiError(400, "invalid", "Unknown platform.");
  try {
    const meta = await requestMeta();
    const res = await deviceLogin({ email, password, deviceName: String(body?.deviceName ?? ""), platform, appVersion: body?.appVersion }, meta);
    return apiJson({ token: res.token, deviceId: res.deviceId }, 201);
  } catch (err) {
    // Wrong password is a 401, not a 409, so the app can show it inline.
    const e = errorResponse(err);
    if (e.status === 409) return apiError(401, "bad_credentials", "That email and password don't match an account.");
    return e;
  }
}
