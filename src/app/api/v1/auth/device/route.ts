import { apiError, apiJson, errorResponse, readJson } from "@/server/api-v1";
import { PLATFORMS, startDeviceCode, type Platform } from "@/server/services/devices";
import { appUrl, requestMeta } from "@/server/request";

export const runtime = "nodejs";

/** Starts browser approval: returns a short code for the person to approve at /device. */
export async function POST(req: Request) {
  const body = await readJson<{ deviceName?: string; platform?: string }>(req);
  const platform = body?.platform as Platform;
  if (!PLATFORMS.includes(platform)) return apiError(400, "invalid", "Unknown platform.");
  try {
    const res = await startDeviceCode({ deviceName: String(body?.deviceName ?? ""), platform }, await requestMeta());
    const base = appUrl();
    return apiJson(
      {
        deviceCode: res.deviceCode,
        userCode: res.userCode,
        verificationUri: `${base}/device`,
        verificationUriComplete: `${base}/device?code=${encodeURIComponent(res.userCode)}`,
        expiresIn: res.expiresIn,
        interval: res.interval,
      },
      201,
    );
  } catch (err) {
    return errorResponse(err);
  }
}
