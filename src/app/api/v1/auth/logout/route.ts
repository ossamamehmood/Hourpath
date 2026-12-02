import { withDevice } from "@/server/api-v1";
import { revokeDevice } from "@/server/services/devices";
import { requestMeta } from "@/server/request";

export const runtime = "nodejs";

/** Signing out in the app revokes its token on the server. */
export async function POST(req: Request) {
  return withDevice(req, async (_tx, auth) => {
    const meta = await requestMeta();
    await revokeDevice(auth.userId, auth.deviceId, { ipHash: meta.ipHash, by: "app" });
    return { ok: true };
  });
}
