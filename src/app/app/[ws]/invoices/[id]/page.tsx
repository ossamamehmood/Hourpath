import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { pageQuery } from "@/server/pages/context";
import { getInvoice, invoiceEntries } from "@/server/services/invoices";
import { NotFoundError, ForbiddenError } from "@/server/errors";
import { can } from "@/lib/roles";
import { dayLabel, duration, money, todayIn } from "@/lib/format";
import { Panel, PanelHeader } from "@/components/ui/misc";
import { InvoiceActions, InvoiceEditor } from "../invoice-client";
import { statusBadge } from "../status";

export const metadata = { title: "Invoice" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function InvoicePage({ params }: PageProps<"/app/[ws]/invoices/[id]">) {
  const { ws, id } = await params;
  if (!UUID.test(id)) notFound();
  const data = await pageQuery(ws, async (tx, ctx) => {
    try {
      const inv = await getInvoice(tx, ctx, id);
      return { ctx, ...inv, entries: await invoiceEntries(tx, ctx, id) };
    } catch (e) {
      if (e instanceof NotFoundError || e instanceof ForbiddenError) return null;
      throw e;
    }
  });
  if (!data) notFound();
  const { ctx, invoice: i, lines, entries } = data;
  const manage = can(ctx.role, "invoices.manage");
  const cur = i.currency;
  const today = todayIn(ctx.workspace.timezone);
  const d = (iso: string) => dayLabel(iso, { month: "short", day: "numeric", year: "numeric" });
  const editing = manage && i.status === "draft";
  const pdfHref = `/api/w/${ws}/invoices/${i.id}/pdf`;

  return (
    <div className="grid gap-6">
      <div>
        <Link href={`/app/${ws}/invoices`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
          <ArrowLeft className="h-4 w-4" /> Invoices
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="hp-rise">
            <p className="eyebrow mb-2 flex items-center gap-2">
              <span className="hp-dot" aria-hidden />
              {i.client_name}
            </p>
            <h1 className="flex flex-wrap items-center gap-3 font-display text-[30px] font-semibold leading-tight tracking-[-0.04em] md:text-[38px]">
              {i.number ?? "Draft invoice"}
              {statusBadge(i, today)}
            </h1>
            <p className="mt-2 text-sm text-muted">
              {i.status === "paid" && i.paid_at ? `Paid ${d(new Date(i.paid_at).toISOString().slice(0, 10))}. ` : ""}
              Due {d(i.due_date)}, {money(i.total_cents, cur)}
            </p>
          </div>
          {manage ? (
            <InvoiceActions slug={ws} id={i.id} status={i.status} pdfHref={pdfHref} />
          ) : (
            <a href={pdfHref} target="_blank" rel="noopener" className="inline-flex h-10 items-center rounded-[10px] border border-line-strong bg-raised px-4 text-sm font-medium shadow-1">
              Download PDF
            </a>
          )}
        </div>
      </div>

      {editing ? (
        <Panel className="hp-rise">
          <PanelHeader title="Edit draft" description="Change any line, add your own, then save. Issuing gives it a number and locks it." />
          <div className="px-5 pb-5">
            <InvoiceEditor
              slug={ws}
              id={i.id}
              currency={cur}
              initial={{ issueDate: i.issue_date, dueDate: i.due_date, discountCents: i.discount_cents, taxBp: i.tax_bp, notes: i.notes, lines }}
            />
          </div>
        </Panel>
      ) : (
        /* The invoice as the client sees it. */
        <article className="hp-rise relative mx-auto w-full max-w-3xl overflow-hidden rounded-[1.25rem] border border-line bg-raised shadow-2" aria-label="Invoice">
          <div className="h-1.5 bg-[linear-gradient(90deg,var(--signal-500),var(--signal-300),var(--tide-400))]" aria-hidden />
          {i.status === "void" && (
            <span className="pointer-events-none absolute right-8 top-24 rotate-12 rounded-xl border-4 border-[var(--coral-500)] px-4 py-1 font-display text-3xl font-bold text-[var(--coral-500)] opacity-60" aria-hidden>
              Void
            </span>
          )}
          {i.status === "paid" && (
            <span className="pointer-events-none absolute right-8 top-24 rotate-12 rounded-xl border-4 border-[var(--signal-600)] px-4 py-1 font-display text-3xl font-bold text-[var(--signal-700)] opacity-70" aria-hidden>
              Paid
            </span>
          )}
          <div className="grid gap-8 p-7 sm:p-10">
            <header className="flex flex-wrap justify-between gap-6">
              <div>
                <p className="font-display text-xl font-semibold tracking-[-0.03em]">{ctx.workspace.name}</p>
                {ctx.workspace.invoice_details && <p className="mt-1 whitespace-pre-line text-[13px] text-muted">{ctx.workspace.invoice_details}</p>}
              </div>
              <dl className="grid grid-cols-[auto_auto] gap-x-6 gap-y-1 text-[13px]">
                <dt className="text-muted">Invoice</dt>
                <dd className="text-right font-medium">{i.number ?? "Draft"}</dd>
                <dt className="text-muted">Issued</dt>
                <dd className="text-right">{d(i.issue_date)}</dd>
                <dt className="text-muted">Due</dt>
                <dd className="text-right">{d(i.due_date)}</dd>
                {i.period_from && i.period_to && (
                  <>
                    <dt className="text-muted">Period</dt>
                    <dd className="text-right">
                      {dayLabel(i.period_from, { month: "short", day: "numeric" })} to {d(i.period_to)}
                    </dd>
                  </>
                )}
              </dl>
            </header>
            <div>
              <p className="text-[12.5px] text-muted">Bill to</p>
              <p className="mt-1 font-medium">{i.client_name}</p>
              {(i.client_contact || i.client_email) && <p className="text-[13px] text-muted">{[i.client_contact, i.client_email].filter(Boolean).join(", ")}</p>}
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[12.5px] text-muted">
                  <th className="pb-2 font-medium">Description</th>
                  <th className="pb-2 text-right font-medium">Qty</th>
                  <th className="hidden pb-2 text-right font-medium sm:table-cell">Rate</th>
                  <th className="pb-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id} className="border-b border-line">
                    <td className="py-3 pr-3">{l.description}</td>
                    <td className="py-3 text-right tabular">{l.kind === "hours" ? `${l.quantity.toFixed(2)} h` : l.quantity}</td>
                    <td className="hidden py-3 text-right tabular text-muted sm:table-cell">{money(l.unit_cents, cur)}</td>
                    <td className="py-3 text-right font-medium tabular">{money(l.amount_cents, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="max-w-sm text-[13px] text-muted">{i.notes && <p className="whitespace-pre-line">{i.notes}</p>}</div>
              <dl className="grid w-full max-w-xs gap-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Subtotal</dt>
                  <dd className="tabular">{money(i.subtotal_cents, cur)}</dd>
                </div>
                {i.discount_cents > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-muted">Discount</dt>
                    <dd className="tabular">-{money(i.discount_cents, cur)}</dd>
                  </div>
                )}
                {i.tax_bp > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-muted">Tax ({i.tax_bp / 100}%)</dt>
                    <dd className="tabular">{money(i.tax_cents, cur)}</dd>
                  </div>
                )}
                <div className="mt-2 flex items-baseline justify-between rounded-xl bg-[var(--signal-400)] px-4 py-3 text-ink-950">
                  <dt className="font-semibold">Total due</dt>
                  <dd className="font-display text-2xl font-semibold tabular">{money(i.total_cents, cur)}</dd>
                </div>
              </dl>
            </div>
          </div>
        </article>
      )}

      {entries.length > 0 && (
        <Panel className="hp-rise">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
              <span>
                <span className="font-display text-[16.5px] font-semibold tracking-[-0.02em]">Time on this invoice</span>
                <span className="ml-2 text-[13px] text-muted">
                  {entries.length} entries, {duration(entries.reduce((n, e) => n + e.seconds, 0))}
                </span>
              </span>
              <span className="text-[13px] text-muted transition group-open:rotate-180">⌄</span>
            </summary>
            <ul className="divide-y divide-[var(--line)] border-t border-line">
              {entries.map((e) => (
                <li key={e.id} className="flex items-center gap-4 px-5 py-2.5 text-sm">
                  <span className="w-20 shrink-0 text-xs text-muted">{dayLabel(e.day, { month: "short", day: "numeric" })}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{e.description || <span className="text-subtle">No description</span>}</span>
                    <span className="block truncate text-xs text-muted">
                      {e.project_name}, {e.user_name}
                    </span>
                  </span>
                  <span className="tabular text-muted">{duration(e.seconds)}</span>
                </li>
              ))}
            </ul>
          </details>
        </Panel>
      )}
    </div>
  );
}
