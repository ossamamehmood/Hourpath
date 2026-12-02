import { apiError, apiJson, errorResponse, readJson } from "@/server/api-v1";
import { pollDeviceCode } from "@/server/services/devices";
import { requestMeta } from "@/server/request";

export const runtime = "nodejs";

/** The app polls this until the code is approved. 202 = keep waiting, 410 = start over. */
export async function POST(req: Request) {
  const body = await readJson<{ deviceCode?: string; appVersion?: string }>(req);
  try {
    const res = await pollDeviceCode(String(body?.deviceCode ?? ""), body?.appVersion ? String(body.appVersion) : null, await requestMeta());
    if (res.status === "pending") return apiJson({ status: "pending" }, 202);
    if (res.status === "expired") return apiError(410, "expired", "The code expired or was declined. Start again.");
    return apiJson({ status: "approved", token: res.token, deviceId: res.deviceId }, 201);
  } catch (err) {
    return errorResponse(err);
  }
}
