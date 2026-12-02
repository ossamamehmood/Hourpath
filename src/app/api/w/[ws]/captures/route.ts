import { routeWorkspace, jsonError, sameOrigin } from "@/server/route";
import { storeScreenshot, THUMB_MAX_BYTES } from "@/server/services/screenshots";
import { sniffImage } from "@/server/images";
import { rateLimit } from "@/server/rate-limit";
import { getSessionUser } from "@/server/auth/session";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: RouteContext<"/api/w/[ws]/captures">) {
  const { ws } = await params;
  if (!sameOrigin(req)) return jsonError(403, "Cross-site request blocked.");
  const user = await getSessionUser();
  if (!user) return jsonError(401, "Sign in first.");
  if (!(await rateLimit(`capture:${user.id}`, 40, 3600))) return jsonError(429, "Too many captures.");
  const fd = await req.formData().catch(() => null);
  const file = fd?.get("image");
  if (!(file instanceof Blob)) return jsonError(400, "No image.");
  if (file.size > 600_000) return jsonError(413, "Capture is too large.");
  const bytes = Buffer.from(await file.arrayBuffer());
  // Accept JPEG/WebP only, checked by magic bytes rather than the declared type.
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const isWebp = bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP";
  if (!isJpeg && !isWebp) return jsonError(415, "Unsupported image.");
  // Optional small preview (WebP), for fast galleries.
  const thumbFile = fd?.get("thumb");
  let thumb: Buffer | null = null;
  if (thumbFile instanceof Blob && thumbFile.size <= THUMB_MAX_BYTES) {
    const t = Buffer.from(await thumbFile.arrayBuffer());
    if (sniffImage(t) === "image/webp") thumb = t;
  }
  const res = await routeWorkspace(ws, (tx, ctx) =>
    storeScreenshot(tx, ctx, {
      bytes,
      mime: isJpeg ? "image/jpeg" : "image/webp",
      width: Number(fd?.get("width")) || 0,
      height: Number(fd?.get("height")) || 0,
      thumb,
    }),
  );
  if (res instanceof Response) return res;
  return Response.json(res, { status: 201 });
}
