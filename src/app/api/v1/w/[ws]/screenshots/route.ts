import { apiError, withDeviceWorkspace } from "@/server/api-v1";
import { storeScreenshot, THUMB_MAX_BYTES } from "@/server/services/screenshots";
import { sniffImage } from "@/server/images";

export const runtime = "nodejs";

/**
 * One screen capture from the desktop app (multipart):
 *   image   WebP or JPEG, at most 600 KB
 *   thumb   optional WebP preview, at most 60 KB
 *   width, height, screenIndex (0 for the main screen)
 *   capturedAt  optional ISO time, for uploads from the offline queue
 */
export async function POST(req: Request, { params }: RouteContext<"/api/v1/w/[ws]/screenshots">) {
  const { ws } = await params;
  if (Number(req.headers.get("content-length") ?? 0) > 800_000) return apiError(413, "too_large", "Capture is too large.");
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("image");
  if (!(file instanceof Blob)) return apiError(400, "invalid", "No image.");
  if (file.size > 600_000) return apiError(413, "too_large", "Capture is too large.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = sniffImage(bytes);
  if (mime !== "image/webp" && mime !== "image/jpeg") return apiError(415, "unsupported", "Send WebP or JPEG.");
  let thumb: Buffer | null = null;
  const thumbFile = fd?.get("thumb");
  if (thumbFile instanceof Blob && thumbFile.size <= THUMB_MAX_BYTES) {
    const t = Buffer.from(await thumbFile.arrayBuffer());
    if (sniffImage(t) === "image/webp") thumb = t;
  }
  const capturedRaw = fd?.get("capturedAt");
  const capturedAt = typeof capturedRaw === "string" && capturedRaw ? new Date(capturedRaw) : null;
  if (capturedAt && Number.isNaN(capturedAt.getTime())) return apiError(400, "invalid", "capturedAt must be an ISO time.");
  return withDeviceWorkspace(
    req,
    ws,
    (tx, ctx) =>
      storeScreenshot(tx, ctx, {
        bytes,
        mime,
        width: Number(fd?.get("width")) || 0,
        height: Number(fd?.get("height")) || 0,
        thumb,
        source: "desktop",
        screenIndex: Number(fd?.get("screenIndex")) || 0,
        capturedAt,
      }),
    201,
  );
}
