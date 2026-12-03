import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { myWorkspaces } from "@/server/pages/context";

const PAGES = new Set(["time", "timesheets", "timeline", "invoices", "reports"]);

/**
 * Home-screen shortcuts (long-press the app icon) land here: open the page
 * in the workspace you used first, since a shortcut can't know your workspace.
 */
export default async function Go({ params }: PageProps<"/app/go/[page]">) {
  const { page } = await params;
  if (!PAGES.has(page)) notFound();
  const user = await requireUser(`/app/go/${page}`);
  const list = await myWorkspaces(user.id);
  redirect(list.length ? `/app/${list[0].slug}/${page}` : "/app/onboarding");
}
