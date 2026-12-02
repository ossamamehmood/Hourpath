import { API_VERSION, apiJson } from "@/server/api-v1";

export const runtime = "nodejs";

/** Lets the desktop app check it's talking to a compatible server. */
export function GET() {
  return apiJson({ name: "HourPath", api: API_VERSION });
}
