import { DESKTOP_DOWNLOAD_URL } from "@/lib/desktop";

/**
 * /download/windows starts the installer download straight away. It points at
 * the newest build GitHub Actions published, so links never need updating.
 */
export function GET() {
  return new Response(null, {
    status: 302,
    headers: { Location: DESKTOP_DOWNLOAD_URL, "Cache-Control": "public, max-age=300" },
  });
}
