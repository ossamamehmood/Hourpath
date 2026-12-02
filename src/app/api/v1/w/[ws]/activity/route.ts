import { apiError, readJson, withDeviceWorkspace } from "@/server/api-v1";
import { recordActivity, type SlotReport } from "@/server/services/activity";

export const runtime = "nodejs";

/**
 * Activity counts and app time per 10-minute slot. Batches let the app send
 * what it queued while offline. Stored only where the workspace allows it.
 */
export async function POST(req: Request, { params }: RouteContext<"/api/v1/w/[ws]/activity">) {
  const { ws } = await params;
  const body = await readJson<{ slots?: SlotReport[] }>(req, 200_000);
  if (!body || !Array.isArray(body.slots)) return apiError(400, "invalid", "Send { slots: [...] }.");
  return withDeviceWorkspace(req, ws, (tx, ctx) => recordActivity(tx, ctx, body.slots!));
}
