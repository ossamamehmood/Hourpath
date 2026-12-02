import { apiError, readJson, withDeviceWorkspace } from "@/server/api-v1";
import { pauseTimer, resumeTimer, startTimer, stopTimer, updateRunning } from "@/server/services/time";

export const runtime = "nodejs";

type Body = {
  action?: "start" | "stop" | "pause" | "resume" | "update";
  projectId?: string | null;
  taskId?: string | null;
  description?: string;
  billable?: boolean;
  /** Required for start: a UUID the app makes once, so a retried start can't double up. */
  clientRequestId?: string;
  /** start: stop whatever is running first. */
  switch?: boolean;
  /** stop: end at this past time instead of now (dropping idle time). */
  endAt?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const optUuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);

/** Start, stop, pause, resume or edit the timer. Same rules as the website. */
export async function POST(req: Request, { params }: RouteContext<"/api/v1/w/[ws]/timer">) {
  const { ws } = await params;
  const body = await readJson<Body>(req);
  if (!body?.action) return apiError(400, "invalid", "Missing action.");
  const projectId = optUuid(body.projectId);
  const taskId = optUuid(body.taskId);
  const description = typeof body.description === "string" ? body.description.slice(0, 2000) : "";
  const billable = typeof body.billable === "boolean" ? body.billable : undefined;
  switch (body.action) {
    case "start": {
      const clientRequestId = optUuid(body.clientRequestId);
      if (!clientRequestId) return apiError(400, "invalid", "clientRequestId must be a UUID.");
      return withDeviceWorkspace(
        req,
        ws,
        (tx, ctx) => startTimer(tx, ctx, { projectId, taskId, description, billable, clientRequestId, switchFrom: Boolean(body.switch) }),
        201,
      );
    }
    case "stop": {
      const endAt = body.endAt ? new Date(body.endAt) : null;
      if (endAt && Number.isNaN(endAt.getTime())) return apiError(400, "invalid", "endAt must be an ISO time.");
      return withDeviceWorkspace(req, ws, (tx, ctx) => stopTimer(tx, ctx, { endAt }));
    }
    case "pause":
      return withDeviceWorkspace(req, ws, (tx, ctx) => pauseTimer(tx, ctx));
    case "resume":
      return withDeviceWorkspace(req, ws, (tx, ctx) => resumeTimer(tx, ctx));
    case "update":
      return withDeviceWorkspace(req, ws, async (tx, ctx) => {
        await updateRunning(tx, ctx, { projectId, taskId, description, billable });
        return { ok: true };
      });
    default:
      return apiError(400, "invalid", "Unknown action.");
  }
}
