import Link from "next/link";
import { redirect } from "next/navigation";
import { AlarmClock, CircleDollarSign, FilePen, Receipt, Wallet } from "lucide-react";
import { pageQuery } from "@/server/pages/context";
import { canSeeInvoices, invoiceStats, listInvoices, readyToBill } from "@/server/services/invoices";
import { listClients } from "@/server/services/workspace";
import { can } from "@/lib/roles";
import { addDays, dayLabel, duration, money, todayIn } from "@/lib/format";
import { EmptyState, PageHeader, Panel, PanelHeader, StatTile, Table, Td, Th } from "@/components/ui/misc";
import { CountUp } from "@/components/portal/portal-ui";
import { NewInvoiceButton } from "./invoice-client";
import { statusBadge } from "./status";

export const metadata = { title: "Invoices" };


export default async function InvoicesPage({ params }: PageProps<"/app/[ws]/invoices">) {
  const { ws } = await params;
  const data = await pageQuery(ws, async (tx, ctx) => {
    if (!canSeeInvoices(ctx)) return null;
    const manage = can(ctx.role, "invoices.manage");
    return {
      ctx,
      manage,
      list: await listInvoices(tx, ctx),
      stats: await invoiceStats(tx, ctx),
      ready: manage ? await readyToBill(tx, ctx) : [],
      clients: manage ? (await listClients(tx, ctx)).map((c) => ({ id: c.id, name: c.name })) : [],
    };
  });
  if (!data) redirect(`/app/${ws}`);
  const { ctx, stats, list, ready, manage } = data;
  const cur = ctx.workspace.currency;
  const today = todayIn(ctx.workspace.timezone);
  const monthStart = `${today.slice(0, 8)}01`;
  const lastMonthStart = `${addDays(monthStart, -1).slice(0, 8)}01`;

  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Billing"
        title="Invoices"
        description={manage ? "Turn tracked time into invoices, send them, and see what's still owed." : "Invoices for your projects, and what's still to pay."}
        actions={manage && <NewInvoiceButton slug={ws} clients={data.clients} defaults={{ from: lastMonthStart, to: addDays(monthStart, -1) }} />}
      />

      <section aria-label="Totals" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile index={0} icon={<Wallet className="h-[18px] w-[18px]" />} label="Awaiting payment" value={<CountUp value={stats.outstanding} kind="money" currency={cur} />} sub="Issued, not paid yet" />
        <StatTile
          index={1}
          icon={<AlarmClock className="h-[18px] w-[18px]" />}
          label="Overdue"
          value={<CountUp value={stats.overdue} kind="money" currency={cur} />}
          sub={stats.overdue_n ? `${stats.overdue_n} invoice${stats.overdue_n === 1 ? "" : "s"} past due` : "Nothing late"}
        />
        <StatTile index={2} icon={<CircleDollarSign className="h-[18px] w-[18px]" />} label="Paid this month" value={<CountUp value={stats.paid_month} kind="money" currency={cur} />} sub={dayLabel(monthStart, { month: "long", year: "numeric" })} />
        {manage ? (
          <StatTile index={3} icon={<FilePen className="h-[18px] w-[18px]" />} label="Drafts" value={<CountUp value={stats.drafts} kind="int" />} sub="Not issued yet" />
        ) : (
          <StatTile index={3} icon={<Receipt className="h-[18px] w-[18px]" />} label="Invoices" value={<CountUp value={list.length} kind="int" />} sub="Issued to you" />
        )}
      </section>

      {manage && ready.length > 0 && (
        <Panel className="hp-rise" style={{ ["--i" as string]: 4 }}>
          <PanelHeader title="Ready to bill" description="Billable time and fixed prices that aren't on an invoice yet." />
          <ul className="grid gap-3 px-5 pb-5 md:grid-cols-2 xl:grid-cols-3">
            {ready.map((r) => (
              <li key={r.client_id} className="hp-lift flex flex-col gap-3 rounded-2xl border border-line bg-bg p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.client_name}</p>
                    <p className="truncate text-xs text-muted">
                      {r.seconds > 0 && r.first_day && r.last_day
                        ? `${duration(r.seconds)} from ${dayLabel(r.first_day, { month: "short", day: "numeric" })} to ${dayLabel(r.last_day, { month: "short", day: "numeric" })}`
                        : "Fixed price only"}
                    </p>
                  </div>
                  <p className="shrink-0 font-display text-lg font-semibold tabular">{money(r.amount_cents + r.fixed_cents, cur)}</p>
                </div>
                <NewInvoiceButton
                  slug={ws}
                  clients={data.clients}
                  defaults={{ clientId: r.client_id, from: r.first_day ?? lastMonthStart, to: r.last_day && r.last_day < today ? r.last_day : today }}
                  label="Invoice this"
                  variant="secondary"
                  size="sm"
                />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel className="hp-rise" style={{ ["--i" as string]: 5 }}>
        <PanelHeader title={manage ? "All invoices" : "Your invoices"} />
        {list.length === 0 ? (
          <EmptyState
            icon={<Receipt className="h-6 w-6" />}
            title="No invoices yet"
            body={manage ? "Create one from the time you've tracked. It starts as a draft you can edit." : "Invoices appear here when they're issued to you."}
            className="pb-10"
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Invoice</Th>
                <Th>Client</Th>
                <Th className="hidden md:table-cell">Issued</Th>
                <Th className="hidden md:table-cell">Due</Th>
                <Th>Status</Th>
                <Th className="text-right">Total</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((i) => (
                <tr key={i.id} className="group">
                  <Td>
                    <Link href={`/app/${ws}/invoices/${i.id}`} className="font-medium underline-offset-4 group-hover:underline">
                      {i.number ?? "Draft"}
                    </Link>
                  </Td>
                  <Td className="max-w-[14rem] truncate">{i.client_name}</Td>
                  <Td className="hidden text-muted md:table-cell">{dayLabel(i.issue_date, { month: "short", day: "numeric", year: "numeric" })}</Td>
                  <Td className="hidden text-muted md:table-cell">{dayLabel(i.due_date, { month: "short", day: "numeric", year: "numeric" })}</Td>
                  <Td>{statusBadge(i, today)}</Td>
                  <Td className="text-right font-medium tabular">{money(i.total_cents, i.currency)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
