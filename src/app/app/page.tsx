import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { myWorkspaces } from "@/server/pages/context";

export default async function AppIndex() {
  const user = await requireUser("/app");
  const list = await myWorkspaces(user.id);
  redirect(list.length ? `/app/${list[0].slug}` : "/app/onboarding");
}
