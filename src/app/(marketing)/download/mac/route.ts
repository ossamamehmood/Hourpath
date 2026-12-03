import { DESKTOP_MAC_URL } from "@/lib/desktop";

/** /download/mac starts the Mac disk image download straight away (newest build). */
export function GET() {
  return new Response(null, {
    status: 302,
    headers: { Location: DESKTOP_MAC_URL, "Cache-Control": "public, max-age=300" },
  });
}
