import { routeWorkspace, jsonError } from "@/server/route";
import { assertCan } from "@/server/services/workspace";
import { render } from "@/server/email";
import { SAMPLE_TITLES, invitationEmail, notificationEmail } from "@/server/email-templates";
import { appUrl } from "@/server/request";

export const runtime = "nodejs";

/** A sample of one notification email, for owners and admins to look over. */
export async function GET(_req: Request, { params }: RouteContext<"/api/w/[ws]/email-preview/[kind]">) {
  const { ws, kind } = await params;
  if (kind !== "invitation" && !Object.hasOwn(SAMPLE_TITLES, kind)) return jsonError(404, "No such email.");
  const res = await routeWorkspace(ws, async (tx, ctx) => {
    assertCan(ctx, "workspace.manage");
    const mail =
      kind === "invitation"
        ? invitationEmail({ to: "elena@example.com", inviter: "Your name", workspace: ctx.workspace.name, role: "client_viewer", clientName: "Harbor & Pine", link: `${appUrl()}/invite/preview` })
        : notificationEmail({ kind, title: SAMPLE_TITLES[kind], href: `/app/${ctx.workspace.slug}`, workspace: ctx.workspace.name, to: "preview@example.com", baseUrl: appUrl() });
    return mail ? `<!-- Subject: ${mail.subject.replace(/--/g, "-")} -->\n${render(mail)}` : null;
  });
  if (res instanceof Response) return res;
  if (!res) return jsonError(404, "No such email.");
  return new Response(res, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
}
