import { routeWorkspace, jsonError } from "@/server/route";
import { getInvoice } from "@/server/services/invoices";
import { invoicePdf } from "@/server/export";
import { dayLabel } from "@/lib/format";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The invoice as a PDF, for its manager or the client it's addressed to. */
export async function GET(_req: Request, { params }: RouteContext<"/api/w/[ws]/invoices/[id]/pdf">) {
  const { ws, id } = await params;
  if (!UUID.test(id)) return jsonError(404, "Invoice not found.");
  const res = await routeWorkspace(ws, async (tx, ctx) => {
    const { invoice: i, lines } = await getInvoice(tx, ctx, id);
    const d = (iso: string) => dayLabel(iso, { month: "short", day: "numeric", year: "numeric" });
    const pdf = await invoicePdf({
      number: i.number,
      status: i.status,
      from: { name: ctx.workspace.name, details: ctx.workspace.invoice_details },
      to: { name: i.client_name, contact: i.client_contact, email: i.client_email },
      issueDate: d(i.issue_date),
      dueDate: d(i.due_date),
      period: i.period_from && i.period_to ? `${d(i.period_from)} to ${d(i.period_to)}` : null,
      currency: i.currency,
      lines,
      subtotal: i.subtotal_cents,
      discount: i.discount_cents,
      taxBp: i.tax_bp,
      tax: i.tax_cents,
      total: i.total_cents,
      notes: i.notes,
    });
    return { pdf, name: `${i.number ?? "draft-invoice"}-${i.client_name}`.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 80) };
  });
  if (res instanceof Response) return res;
  return new Response(new Uint8Array(res.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${res.name}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
