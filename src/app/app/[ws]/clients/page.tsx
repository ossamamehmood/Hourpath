import Link from "next/link";
import { redirect } from "next/navigation";
import { Briefcase } from "lucide-react";
import { pageQuery } from "@/server/pages/context";
import { listClients } from "@/server/services/workspace";
import { can } from "@/lib/roles";
import { duration, percent } from "@/lib/format";
import { Badge, EmptyState, PageHeader, Panel, Table, Td, Th } from "@/components/ui/misc";
import { NewClientButton } from "./client-buttons";

export const metadata = { title: "Clients" };

export default async function ClientsPage({ params, searchParams }: PageProps<"/app/[ws]/clients">) {
  const { ws } = await params;
  const { archived } = await searchParams;
  const showArchived = archived === "1";
  const data = await pageQuery(ws, async (tx, ctx) => ({ ctx, clients: await listClients(tx, ctx, { includeArchived: showArchived }) }));
  const { ctx } = data;
  if (ctx.role === "freelancer") redirect(`/app/${ws}/projects`);
  if (ctx.role === "client_viewer" && ctx.clientId) redirect(`/app/${ws}/clients/${ctx.clientId}`);
  const manage = can(ctx.role, "clients.manage");
  const list = showArchived ? data.clients.filter((c) => c.archived_at) : data.clients;
  return (
    <div>
      <PageHeader
        eyebrow="Clients"
        title={showArchived ? "Archived clients" : "Clients"}
        description="Who the work is for. Each client can get its own read-only report link."
        actions={
          <>
            <Link href={`/app/${ws}/clients${showArchived ? "" : "?archived=1"}`} className="text-sm text-muted hover:text-fg">
              {showArchived ? "Show active" : "Show archived"}
            </Link>
            {manage && <NewClientButton slug={ws} />}
          </>
        }
      />
      <Panel>
        {list.length === 0 ? (
          <EmptyState icon={<Briefcase className="h-6 w-6" />} title={showArchived ? "Nothing archived" : "No clients yet"} body={manage ? "Add a client, then create projects for them." : undefined} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Client</Th>
                <Th className="hidden md:table-cell">Contact</Th>
                <Th className="text-right">Projects</Th>
                <Th className="text-right">Tracked</Th>
                <Th className="hidden text-right sm:table-cell">Billable</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id} className="hover:bg-[color-mix(in_oklab,var(--signal-500)_8%,var(--bg-raised))]">
                  <Td>
                    <Link href={`/app/${ws}/clients/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                    {c.archived_at && <Badge tone="warning" className="ml-2">Archived</Badge>}
                  </Td>
                  <Td className="hidden text-muted md:table-cell">{c.contact_name ?? c.contact_email ?? "—"}</Td>
                  <Td className="text-right tabular">{c.project_count}</Td>
                  <Td className="text-right tabular">{duration(c.tracked_seconds)}</Td>
                  <Td className="hidden text-right tabular text-muted sm:table-cell">{percent(c.billable_seconds, c.tracked_seconds)}%</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
