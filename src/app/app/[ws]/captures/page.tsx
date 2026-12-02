import Link from "next/link";
import { Camera } from "lucide-react";
import { pageQuery } from "@/server/pages/context";
import { listScreenshots } from "@/server/services/screenshots";
import { listMembers } from "@/server/services/workspace";
import { can } from "@/lib/roles";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { CaptureGrid } from "./capture-grid";

export const metadata = { title: "Captures" };

export default async function CapturesPage({ params, searchParams }: PageProps<"/app/[ws]/captures">) {
  const { ws } = await params;
  const sp = await searchParams;
  const data = await pageQuery(ws, async (tx, ctx, user) => {
    const viewAll = can(ctx.role, "screenshots.view_all");
    const target = viewAll && typeof sp.member === "string" && /^[0-9a-f-]{36}$/i.test(sp.member) ? sp.member : user.id;
    return {
      ctx,
      user,
      viewAll,
      target,
      shots: await listScreenshots(tx, ctx, { userId: target }),
      members: viewAll ? await listMembers(tx, ctx) : [],
    };
  });
  const { ctx } = data;
  const targetName = data.members.find((m) => m.user_id === data.target)?.name ?? "You";
  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Captures"
        title={data.target === data.user.id ? "Your screen captures" : `${targetName}'s captures`}
        description={`Encrypted, kept for ${ctx.workspace.screenshot_retention_days} days, visible only to the person captured and workspace admins.${ctx.workspace.screenshots_enabled ? "" : " Capture is currently turned off for this workspace."}`}
      />
      {data.viewAll && data.members.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {data.members
            .filter((m) => m.role !== "client_viewer")
            .map((m) => (
              <Link
                key={m.user_id}
                href={`/app/${ws}/captures?member=${m.user_id}`}
                className={`rounded-full border px-3 py-1 text-sm ${m.user_id === data.target ? "border-fg bg-raised font-medium" : "border-line text-muted hover:text-fg"}`}
              >
                {m.name}
              </Link>
            ))}
        </div>
      )}
      {data.shots.length === 0 ? (
        <Panel>
          <EmptyState icon={<Camera className="h-6 w-6" />} title="No captures" body="Captures appear here only after someone chooses to share their screen while tracking." />
        </Panel>
      ) : (
        <CaptureGrid
          slug={ws}
          canDelete={data.target === data.user.id || data.viewAll}
          shots={data.shots.map((s) => ({
            id: s.id,
            capturedAt: new Date(s.captured_at).toISOString(),
            label: [s.project_name, s.description].filter(Boolean).join(" · ") || "No project",
            width: s.width,
            height: s.height,
          }))}
        />
      )}
    </div>
  );
}
